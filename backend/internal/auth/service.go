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
	"strings"
	"time"

	"codedispatch-preview/internal/provider"
)

var ErrInvalidState = errors.New("invalid oauth state")
var ErrInvalidSession = errors.New("invalid session")
var ErrNotConfigured = errors.New("oauth provider not configured")

type User struct{ ID, GitLabUserID, Username, Email string }
type Credential struct{ Provider, ProviderUserID, Account string }
type userIDKey struct{}

func WithUserID(ctx context.Context, userID string) context.Context {
	return context.WithValue(ctx, userIDKey{}, userID)
}
func UserID(ctx context.Context) string { value, _ := ctx.Value(userIDKey{}).(string); return value }

type Store interface {
	SaveOAuthState(context.Context, string, string, string, string, time.Time) error
	ConsumeOAuthState(context.Context, string, string) (string, string, error)
	UpsertUser(context.Context, provider.Identity) (User, error)
	SaveCredential(context.Context, string, string, provider.Identity, []byte, []byte, *time.Time) error
	CreateSession(context.Context, string, string, time.Time) error
	UserBySession(context.Context, string) (User, error)
	DeleteSession(context.Context, string) error
	ListCredentials(context.Context, string) ([]Credential, error)
	GetCredential(context.Context, string, string) ([]byte, error)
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
	return &Service{store: store, clients: byName, key: key, secure: secureCookie, sessionTTL: 7 * 24 * time.Hour, stateTTL: 10 * time.Minute}, nil
}
func (s *Service) Client(name string) provider.Client { return s.clients[name] }
func (s *Service) Start(ctx context.Context, name, redirectURI, linkUser string) (string, string, error) {
	client := s.clients[name]
	if client == nil || !client.Configured() {
		return "", "", ErrNotConfigured
	}
	state, err := randomToken(32)
	if err != nil {
		return "", "", err
	}
	purpose := "login"
	if linkUser != "" {
		purpose = "link"
	}
	if err := s.store.SaveOAuthState(ctx, hash(state), name, purpose, linkUser, time.Now().Add(s.stateTTL)); err != nil {
		return "", "", err
	}
	return client.AuthorizationURL(state, redirectURI), state, nil
}
func (s *Service) Complete(ctx context.Context, name, code, state, redirectURI, expectedUserID string) (User, string, string, error) {
	client := s.clients[name]
	if client == nil || !client.Configured() {
		return User{}, "", "", ErrNotConfigured
	}
	storedUser, purpose, err := s.store.ConsumeOAuthState(ctx, hash(state), name)
	if err != nil {
		return User{}, "", "", ErrInvalidState
	}
	if (purpose == "login" && (name != "gitlab" || storedUser != "")) || (purpose == "link" && (name == "gitlab" || storedUser == "")) {
		return User{}, "", "", ErrInvalidState
	}
	if purpose == "link" && (expectedUserID == "" || expectedUserID != storedUser) {
		return User{}, "", "", ErrInvalidState
	}
	token, err := client.ExchangeCode(ctx, code, redirectURI)
	if err != nil {
		return User{}, "", "", err
	}
	identity, err := client.CurrentUser(ctx, token)
	if err != nil {
		return User{}, "", "", err
	}
	userID := storedUser
	if purpose == "login" {
		user, err := s.store.UpsertUser(ctx, identity)
		if err != nil {
			return User{}, "", "", err
		}
		userID = user.ID
	} else if userID == "" {
		return User{}, "", "", ErrInvalidState
	}
	access, err := s.encrypt([]byte(token.AccessToken))
	if err != nil {
		return User{}, "", "", err
	}
	var refresh []byte
	if token.RefreshToken != "" {
		refresh, err = s.encrypt([]byte(token.RefreshToken))
		if err != nil {
			return User{}, "", "", err
		}
	}
	if err := s.store.SaveCredential(ctx, userID, name, identity, access, refresh, token.ExpiresAt); err != nil {
		return User{}, "", "", err
	}
	if purpose == "link" {
		return User{ID: userID}, "", identity.Username, nil
	}
	if name != "gitlab" {
		return User{}, "", "", ErrInvalidState
	}
	session, err := randomToken(32)
	if err != nil {
		return User{}, "", "", err
	}
	if err := s.store.CreateSession(ctx, hash(session), userID, time.Now().Add(s.sessionTTL)); err != nil {
		return User{}, "", "", err
	}
	user, err := s.store.UserBySession(ctx, hash(session))
	if err != nil {
		return User{}, "", "", err
	}
	return user, session, identity.Username, nil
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
	if providerName == "gitlab" {
		return ErrNotConfigured
	}
	if providerName != "github" && providerName != "gitee" {
		return ErrNotConfigured
	}
	return s.store.DisconnectProvider(ctx, userID, providerName)
}
func (s *Service) AccessToken(ctx context.Context, userID, providerName string) (provider.Token, error) {
	client := s.clients[providerName]
	if client == nil || !client.Configured() {
		return provider.Token{}, ErrNotConfigured
	}
	ciphertext, err := s.store.GetCredential(ctx, userID, providerName)
	if err != nil {
		return provider.Token{}, err
	}
	plain, err := Decrypt(ciphertext, s.key)
	if err != nil {
		return provider.Token{}, err
	}
	return provider.Token{AccessToken: string(plain)}, nil
}
func (s *Service) encrypt(plain []byte) ([]byte, error) {
	block, err := aes.NewCipher(s.key)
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
