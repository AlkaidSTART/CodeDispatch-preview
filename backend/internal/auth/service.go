package auth

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"errors"
	"io"
	"regexp"
	"strings"
	"time"

	"codedispatch-preview/internal/provider"
	"github.com/google/uuid"
	"golang.org/x/crypto/bcrypt"
)

var (
	ErrInvalidState            = errors.New("invalid oauth state")
	ErrInvalidSession          = errors.New("invalid session")
	ErrNotConfigured           = errors.New("oauth provider not configured")
	ErrInvalidUsername         = errors.New("invalid username")
	ErrWeakPassword            = errors.New("password must be 8-72 bytes")
	ErrUsernameTaken           = errors.New("username already exists")
	ErrInvalidCredentials      = errors.New("invalid credentials")
	ErrReauthorizationRequired = errors.New("provider reauthorization required")
)

var usernamePattern = regexp.MustCompile(`^[a-z0-9][a-z0-9_-]{2,31}$`)

type User struct{ ID, Username string }
type Credential struct{ Provider, ProviderUserID, Account string }
type StoredCredential struct {
	ProviderUserID string
	Account        string
	AccessToken    []byte
	RefreshToken   []byte
	ExpiresAt      *time.Time
}
type userIDKey struct{}

func WithUserID(ctx context.Context, userID string) context.Context {
	return context.WithValue(ctx, userIDKey{}, userID)
}

func UserID(ctx context.Context) string {
	value, _ := ctx.Value(userIDKey{}).(string)
	return value
}

type Store interface {
	SaveOAuthState(context.Context, string, string, string, string, time.Time) error
	ConsumeOAuthState(context.Context, string, string) (string, string, error)
	CreateUser(context.Context, string, string, string) (User, error)
	UserCredentialsByUsername(context.Context, string) (User, string, error)
	SaveCredential(context.Context, string, string, provider.Identity, []byte, []byte, *time.Time) error
	CreateSession(context.Context, string, string, time.Time) error
	UserBySession(context.Context, string) (User, error)
	DeleteSession(context.Context, string) error
	ListCredentials(context.Context, string) ([]Credential, error)
	GetCredential(context.Context, string, string) (StoredCredential, error)
	DisconnectProvider(context.Context, string, string) error
	DeleteRepository(context.Context, string, string) error
}

type Service struct {
	store                Store
	clients              map[string]provider.Client
	key                  []byte
	secure               bool
	sessionTTL, stateTTL time.Duration
}

func New(store Store, clients []provider.Client, encryptionKey []byte, secureCookie bool) (*Service, error) {
	if len(encryptionKey) != 32 {
		return nil, errors.New("TOKEN_ENCRYPTION_KEY must be 32 bytes")
	}
	key := append([]byte(nil), encryptionKey...)
	byName := map[string]provider.Client{}
	for _, client := range clients {
		if client != nil {
			byName[client.Name()] = client
		}
	}
	return &Service{
		store:      store,
		clients:    byName,
		key:        key,
		secure:     secureCookie,
		sessionTTL: 7 * 24 * time.Hour,
		stateTTL:   10 * time.Minute,
	}, nil
}

func (s *Service) Client(name string) provider.Client { return s.clients[name] }

func (s *Service) Register(ctx context.Context, username, password string) (User, string, error) {
	username = normalizeUsername(username)
	if !usernamePattern.MatchString(username) {
		return User{}, "", ErrInvalidUsername
	}
	if len(password) < 8 || len(password) > 72 {
		return User{}, "", ErrWeakPassword
	}
	passwordHash, err := bcrypt.GenerateFromPassword([]byte(password), bcrypt.DefaultCost)
	if err != nil {
		return User{}, "", err
	}
	user, err := s.store.CreateUser(ctx, uuid.NewString(), username, string(passwordHash))
	if err != nil {
		return User{}, "", err
	}
	session, err := s.createSession(ctx, user)
	if err != nil {
		return User{}, "", err
	}
	return user, session, nil
}

func (s *Service) Login(ctx context.Context, username, password string) (User, string, error) {
	username = normalizeUsername(username)
	if !usernamePattern.MatchString(username) || password == "" {
		return User{}, "", ErrInvalidCredentials
	}
	user, passwordHash, err := s.store.UserCredentialsByUsername(ctx, username)
	if err != nil || passwordHash == "" {
		return User{}, "", ErrInvalidCredentials
	}
	if err := bcrypt.CompareHashAndPassword([]byte(passwordHash), []byte(password)); err != nil {
		return User{}, "", ErrInvalidCredentials
	}
	session, err := s.createSession(ctx, user)
	if err != nil {
		return User{}, "", err
	}
	return user, session, nil
}

func (s *Service) createSession(ctx context.Context, user User) (string, error) {
	session, err := randomToken(32)
	if err != nil {
		return "", err
	}
	if err := s.store.CreateSession(ctx, hash(session), user.ID, time.Now().Add(s.sessionTTL)); err != nil {
		return "", err
	}
	return session, nil
}

func (s *Service) StartLink(ctx context.Context, name, redirectURI, userID string) (string, string, error) {
	if !validProviderName(name) || strings.TrimSpace(userID) == "" {
		return "", "", ErrInvalidState
	}
	client := s.clients[name]
	if client == nil || !client.Configured() {
		return "", "", ErrNotConfigured
	}
	state, err := randomToken(32)
	if err != nil {
		return "", "", err
	}
	if err := s.store.SaveOAuthState(ctx, hash(state), name, "link", userID, time.Now().Add(s.stateTTL)); err != nil {
		return "", "", err
	}
	return client.AuthorizationURL(state, redirectURI), state, nil
}

func (s *Service) CompleteLink(ctx context.Context, name, code, state, redirectURI, expectedUserID string) (string, error) {
	if !validProviderName(name) {
		return "", ErrInvalidState
	}
	client := s.clients[name]
	if client == nil || !client.Configured() {
		return "", ErrNotConfigured
	}
	storedUser, purpose, err := s.store.ConsumeOAuthState(ctx, hash(state), name)
	if err != nil || purpose != "link" || storedUser == "" {
		return "", ErrInvalidState
	}
	if expectedUserID == "" || expectedUserID != storedUser {
		return "", ErrInvalidState
	}
	token, err := client.ExchangeCode(ctx, code, redirectURI)
	if err != nil {
		return "", err
	}
	identity, err := client.CurrentUser(ctx, token)
	if err != nil {
		return "", err
	}
	access, err := s.encrypt([]byte(token.AccessToken))
	if err != nil {
		return "", err
	}
	var refresh []byte
	if token.RefreshToken != "" {
		refresh, err = s.encrypt([]byte(token.RefreshToken))
		if err != nil {
			return "", err
		}
	}
	if err := s.store.SaveCredential(ctx, storedUser, name, identity, access, refresh, token.ExpiresAt); err != nil {
		return "", err
	}
	return identity.Username, nil
}

func (s *Service) Authenticate(ctx context.Context, session string) (User, error) {
	if session == "" {
		return User{}, ErrInvalidSession
	}
	return s.store.UserBySession(ctx, hash(session))
}

func (s *Service) SignOut(ctx context.Context, session string) error {
	if session == "" {
		return nil
	}
	return s.store.DeleteSession(ctx, hash(session))
}

func (s *Service) LinkedProviders(ctx context.Context, userID string) ([]Credential, error) {
	return s.store.ListCredentials(ctx, userID)
}

func (s *Service) Disconnect(ctx context.Context, userID, providerName string) error {
	if !validProviderName(providerName) {
		return ErrNotConfigured
	}
	return s.store.DisconnectProvider(ctx, userID, providerName)
}

func (s *Service) AccessToken(ctx context.Context, userID, providerName string) (provider.Token, error) {
	client := s.clients[providerName]
	if client == nil || !client.Configured() {
		return provider.Token{}, ErrNotConfigured
	}
	stored, err := s.store.GetCredential(ctx, userID, providerName)
	if err != nil {
		return provider.Token{}, err
	}
	plain, err := Decrypt(stored.AccessToken, s.key)
	if err != nil {
		return provider.Token{}, err
	}
	token := provider.Token{AccessToken: string(plain), ExpiresAt: stored.ExpiresAt}
	if providerName == "github" && stored.ExpiresAt != nil && !stored.ExpiresAt.After(time.Now().Add(time.Minute)) {
		return s.refreshCredential(ctx, userID, providerName, stored)
	}
	return token, nil
}

func (s *Service) RefreshAccessToken(ctx context.Context, userID, providerName string) (provider.Token, error) {
	stored, err := s.store.GetCredential(ctx, userID, providerName)
	if err != nil {
		return provider.Token{}, err
	}
	return s.refreshCredential(ctx, userID, providerName, stored)
}

func (s *Service) refreshCredential(ctx context.Context, userID, providerName string, stored StoredCredential) (provider.Token, error) {
	client := s.clients[providerName]
	if client == nil || !client.Configured() {
		return provider.Token{}, ErrNotConfigured
	}
	if len(stored.RefreshToken) == 0 {
		return provider.Token{}, ErrReauthorizationRequired
	}
	plainRefresh, err := Decrypt(stored.RefreshToken, s.key)
	if err != nil {
		return provider.Token{}, err
	}
	refreshed, err := client.RefreshToken(ctx, string(plainRefresh))
	if errors.Is(err, provider.ErrUnauthorized) || errors.Is(err, provider.ErrInvalid) {
		return provider.Token{}, ErrReauthorizationRequired
	}
	if err != nil {
		return provider.Token{}, err
	}
	effectiveRefresh := refreshed.RefreshToken
	if effectiveRefresh == "" {
		effectiveRefresh = string(plainRefresh)
	}
	access, err := s.encrypt([]byte(refreshed.AccessToken))
	if err != nil {
		return provider.Token{}, err
	}
	refresh, err := s.encrypt([]byte(effectiveRefresh))
	if err != nil {
		return provider.Token{}, err
	}
	identity := provider.Identity{ID: stored.ProviderUserID, Username: stored.Account}
	if err := s.store.SaveCredential(ctx, userID, providerName, identity, access, refresh, refreshed.ExpiresAt); err != nil {
		return provider.Token{}, err
	}
	refreshed.RefreshToken = effectiveRefresh
	return refreshed, nil
}

func (s *Service) encrypt(plain []byte) ([]byte, error) {
	return Encrypt(plain, s.key)
}

func Encrypt(plain, key []byte) ([]byte, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		return nil, err
	}
	return append(nonce, gcm.Seal(nil, nonce, plain, nil)...), nil
}

func Decrypt(ciphertext, key []byte) ([]byte, error) {
	block, err := aes.NewCipher(key)
	if err != nil {
		return nil, err
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		return nil, err
	}
	if len(ciphertext) < gcm.NonceSize() {
		return nil, errors.New("invalid ciphertext")
	}
	return gcm.Open(nil, ciphertext[:gcm.NonceSize()], ciphertext[gcm.NonceSize():], nil)
}

func validProviderName(name string) bool {
	return name == "gitlab" || name == "github" || name == "gitee"
}

func normalizeUsername(value string) string {
	return strings.ToLower(strings.TrimSpace(value))
}

func hash(value string) string {
	sum := sha256.Sum256([]byte(value))
	return hex.EncodeToString(sum[:])
}

func randomToken(size int) (string, error) {
	buf := make([]byte, size)
	if _, err := io.ReadFull(rand.Reader, buf); err != nil {
		return "", err
	}
	return base64.RawURLEncoding.EncodeToString(buf), nil
}

func EncryptionKey(value string) ([]byte, error) {
	value = strings.TrimSpace(value)
	if value == "" {
		return nil, errors.New("TOKEN_ENCRYPTION_KEY is required")
	}
	if decoded, err := base64.StdEncoding.DecodeString(value); err == nil && len(decoded) == 32 {
		return decoded, nil
	}
	if len(value) == 32 {
		return []byte(value), nil
	}
	return nil, errors.New("TOKEN_ENCRYPTION_KEY must be 32 bytes or base64 encoded 32 bytes")
}

func (s *Service) SecureCookie() bool { return s.secure }
