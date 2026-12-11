package auth

import (
	"context"
	"errors"
	"strings"
	"testing"
	"time"

	"codedispatch-preview/internal/provider"
)

type memoryStore struct {
	states map[string]struct {
		provider, purpose, user string
		expires                 time.Time
	}
	credentials map[string]StoredCredential
	users       map[string]User
	usernames   map[string]string
	passwords   map[string]string
	sessions    map[string]User
}

func newMemoryStore() *memoryStore {
	return &memoryStore{
		states: map[string]struct {
			provider, purpose, user string
			expires                 time.Time
		}{},
		credentials: map[string]StoredCredential{},
		users:       map[string]User{},
		usernames:   map[string]string{},
		passwords:   map[string]string{},
		sessions:    map[string]User{},
	}
}

func (s *memoryStore) SaveOAuthState(_ context.Context, key, p, purpose, user string, expires time.Time) error {
	s.states[key] = struct {
		provider, purpose, user string
		expires                 time.Time
	}{p, purpose, user, expires}
	return nil
}

func (s *memoryStore) ConsumeOAuthState(_ context.Context, key, p string) (string, string, error) {
	item, ok := s.states[key]
	if ok {
		delete(s.states, key)
	}
	if !ok || item.provider != p || time.Now().After(item.expires) {
		return "", "", ErrInvalidState
	}
	return item.user, item.purpose, nil
}

func (s *memoryStore) CreateUser(_ context.Context, id, username, passwordHash string) (User, error) {
	normalized := strings.ToLower(strings.TrimSpace(username))
	if _, exists := s.usernames[normalized]; exists {
		return User{}, ErrUsernameTaken
	}
	item := User{ID: id, Username: normalized}
	s.users[id] = item
	s.usernames[normalized] = id
	s.passwords[id] = passwordHash
	return item, nil
}

func (s *memoryStore) UserCredentialsByUsername(_ context.Context, username string) (User, string, error) {
	id, ok := s.usernames[strings.ToLower(strings.TrimSpace(username))]
	if !ok {
		return User{}, "", ErrInvalidCredentials
	}
	return s.users[id], s.passwords[id], nil
}

func (s *memoryStore) SaveCredential(_ context.Context, user, p string, identity provider.Identity, access, refresh []byte, expires *time.Time) error {
	s.credentials[user+":"+p] = StoredCredential{
		ProviderUserID: identity.ID,
		Account:        identity.Username,
		AccessToken:    append([]byte(nil), access...),
		RefreshToken:   append([]byte(nil), refresh...),
		ExpiresAt:      expires,
	}
	return nil
}

func (s *memoryStore) CreateSession(_ context.Context, key, user string, _ time.Time) error {
	s.sessions[key] = s.users[user]
	return nil
}

func (s *memoryStore) UserBySession(_ context.Context, key string) (User, error) {
	item, ok := s.sessions[key]
	if !ok {
		return User{}, ErrInvalidSession
	}
	return item, nil
}

func (s *memoryStore) DeleteSession(_ context.Context, key string) error {
	delete(s.sessions, key)
	return nil
}

func (s *memoryStore) ListCredentials(context.Context, string) ([]Credential, error) { return nil, nil }

func (s *memoryStore) GetCredential(_ context.Context, user, p string) (StoredCredential, error) {
	item, ok := s.credentials[user+":"+p]
	if !ok {
		return StoredCredential{}, ErrNotConfigured
	}
	item.AccessToken = append([]byte(nil), item.AccessToken...)
	item.RefreshToken = append([]byte(nil), item.RefreshToken...)
	return item, nil
}

func (s *memoryStore) DisconnectProvider(_ context.Context, user, p string) error {
	delete(s.credentials, user+":"+p)
	return nil
}

func (s *memoryStore) DeleteRepository(context.Context, string, string) error { return nil }

type fixedProvider struct {
	name       string
	configured bool
}

type refreshingProvider struct {
	fixedProvider
	expectedRefresh string
	result          provider.Token
	err             error
	calls           int
}

func (p *refreshingProvider) RefreshToken(_ context.Context, refreshToken string) (provider.Token, error) {
	p.calls++
	if refreshToken != p.expectedRefresh {
		return provider.Token{}, provider.ErrUnauthorized
	}
	return p.result, p.err
}

func (p fixedProvider) Name() string     { return p.name }
func (p fixedProvider) Configured() bool { return p.configured }
func (p fixedProvider) AuthorizationURL(state, redirect string) string {
	return redirect + "?state=" + state
}
func (p fixedProvider) ExchangeCode(context.Context, string, string) (provider.Token, error) {
	return provider.Token{AccessToken: "oauth-access"}, nil
}
func (p fixedProvider) RefreshToken(context.Context, string) (provider.Token, error) {
	return provider.Token{}, provider.ErrUnauthorized
}
func (p fixedProvider) CurrentUser(context.Context, provider.Token) (provider.Identity, error) {
	return provider.Identity{ID: "42", Username: "tester"}, nil
}
func (p fixedProvider) ListProjects(context.Context, provider.Token) ([]provider.Project, error) {
	return []provider.Project{}, nil
}
func (p fixedProvider) GetProject(context.Context, provider.Token, string) (provider.Project, error) {
	return provider.Project{}, provider.ErrUnavailable
}
func (p fixedProvider) GetIssue(context.Context, provider.Token, string, int) (provider.Issue, error) {
	return provider.Issue{}, provider.ErrUnavailable
}
func (p fixedProvider) ListIssues(context.Context, provider.Token, string, int, int) ([]provider.Issue, bool, error) {
	return nil, false, provider.ErrUnavailable
}
func (p fixedProvider) ListPullRequests(context.Context, provider.Token, string, int, int) ([]provider.PullRequest, bool, error) {
	return nil, false, provider.ErrUnavailable
}
func (p fixedProvider) ListLabels(context.Context, provider.Token, string) ([]provider.Label, error) {
	return nil, provider.ErrUnavailable
}
func (p fixedProvider) UpdateIssueLabels(context.Context, provider.Token, string, int, []string) ([]string, error) {
	return nil, provider.ErrUnavailable
}
func (p fixedProvider) GetPullRequest(context.Context, provider.Token, string, int) (provider.PullRequest, error) {
	return provider.PullRequest{}, provider.ErrUnavailable
}
func (p fixedProvider) ListIssueComments(context.Context, provider.Token, string, int) ([]provider.Comment, error) {
	return nil, provider.ErrUnavailable
}
func (p fixedProvider) ListPullRequestComments(context.Context, provider.Token, string, int) ([]provider.Comment, error) {
	return nil, provider.ErrUnavailable
}

func TestRegisterAndLoginUseBcryptSessions(t *testing.T) {
	store := newMemoryStore()
	service, err := New(store, nil, []byte("01234567890123456789012345678901"), true)
	if err != nil {
		t.Fatal(err)
	}
	user, session, err := service.Register(context.Background(), "Alice_01", "correct-horse")
	if err != nil {
		t.Fatal(err)
	}
	if user.Username != "alice_01" || session == "" {
		t.Fatalf("register result=(%+v,%q)", user, session)
	}
	if hash := store.passwords[user.ID]; hash == "" || hash == "correct-horse" || !strings.HasPrefix(hash, "$2") {
		t.Fatalf("password hash was not bcrypt: %q", hash)
	}
	authenticated, err := service.Authenticate(context.Background(), session)
	if err != nil || authenticated.ID != user.ID {
		t.Fatalf("Authenticate()=(%+v,%v)", authenticated, err)
	}
	if _, _, err := service.Register(context.Background(), "ALICE_01", "another-password"); !errors.Is(err, ErrUsernameTaken) {
		t.Fatalf("duplicate register error=%v", err)
	}
	loginUser, loginSession, err := service.Login(context.Background(), "aLiCe_01", "correct-horse")
	if err != nil || loginUser.ID != user.ID || loginSession == "" {
		t.Fatalf("Login()=(%+v,%q,%v)", loginUser, loginSession, err)
	}
	if _, _, err := service.Login(context.Background(), "alice_01", "wrong-password"); !errors.Is(err, ErrInvalidCredentials) {
		t.Fatalf("wrong password error=%v", err)
	}
	if err := service.SignOut(context.Background(), loginSession); err != nil {
		t.Fatal(err)
	}
	if _, err := service.Authenticate(context.Background(), loginSession); !errors.Is(err, ErrInvalidSession) {
		t.Fatalf("signed-out session error=%v", err)
	}
}

func TestRegistrationValidatesUsernameAndPassword(t *testing.T) {
	store := newMemoryStore()
	service, err := New(store, nil, []byte("01234567890123456789012345678901"), true)
	if err != nil {
		t.Fatal(err)
	}
	for _, username := range []string{"ab", "-alice", "alice.name", strings.Repeat("a", 33)} {
		if _, _, err := service.Register(context.Background(), username, "valid-password"); !errors.Is(err, ErrInvalidUsername) {
			t.Errorf("username %q error=%v", username, err)
		}
	}
	if _, _, err := service.Register(context.Background(), "alice", "short"); !errors.Is(err, ErrWeakPassword) {
		t.Fatalf("short password error=%v", err)
	}
}

func TestOAuthStateIsProviderAndUserBoundAndOneTime(t *testing.T) {
	store := newMemoryStore()
	store.users["local-user"] = User{ID: "local-user", Username: "alice"}
	service, err := New(store, []provider.Client{fixedProvider{"gitlab", true}}, []byte("01234567890123456789012345678901"), true)
	if err != nil {
		t.Fatal(err)
	}
	if _, _, err := service.StartLink(context.Background(), "gitlab", "https://example.test/callback", ""); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("start without local user error=%v", err)
	}
	_, state, err := service.StartLink(context.Background(), "gitlab", "https://example.test/callback", "local-user")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := service.CompleteLink(context.Background(), "github", "code", state, "https://example.test/callback", "local-user"); !errors.Is(err, ErrNotConfigured) {
		t.Fatalf("unknown provider error=%v", err)
	}
	if _, err := service.CompleteLink(context.Background(), "gitlab", "code", state, "https://example.test/callback", "another-user"); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("mismatched user error=%v", err)
	}
	_, state, err = service.StartLink(context.Background(), "gitlab", "https://example.test/callback", "local-user")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := service.CompleteLink(context.Background(), "gitlab", "code", state, "https://example.test/callback", "local-user"); err != nil {
		t.Fatalf("CompleteLink() error=%v", err)
	}
	if _, err := service.CompleteLink(context.Background(), "gitlab", "code", state, "https://example.test/callback", "local-user"); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("replayed state error=%v", err)
	}
}

func TestTokenEncryptionAuthenticatesCiphertextAndWrongKey(t *testing.T) {
	store := newMemoryStore()
	service, err := New(store, []provider.Client{fixedProvider{"gitlab", true}}, []byte("01234567890123456789012345678901"), true)
	if err != nil {
		t.Fatal(err)
	}
	ciphertext, err := service.encrypt([]byte("secret-token"))
	if err != nil {
		t.Fatal(err)
	}
	plain, err := Decrypt(ciphertext, []byte("01234567890123456789012345678901"))
	if err != nil || string(plain) != "secret-token" {
		t.Fatalf("decrypt=(%q,%v)", plain, err)
	}
	if _, err := Decrypt(ciphertext, []byte("11234567890123456789012345678901")); err == nil {
		t.Fatal("wrong key decrypted token")
	}
	ciphertext[len(ciphertext)-1] ^= 0xff
	if _, err := Decrypt(ciphertext, []byte("01234567890123456789012345678901")); err == nil {
		t.Fatal("tampered ciphertext decrypted")
	}
}

func TestEncryptionKeyRequiresThirtyTwoBytes(t *testing.T) {
	for _, value := range []string{"", strings.Repeat("x", 31)} {
		if _, err := EncryptionKey(value); err == nil {
			t.Errorf("EncryptionKey(%q) should fail", value)
		}
	}
	if key, err := EncryptionKey(strings.Repeat("x", 32)); err != nil || len(key) != 32 {
		t.Fatalf("32 byte key=(%d,%v)", len(key), err)
	}
}

func TestAccessTokenRefreshesExpiredGitHubCredentialAndPersistsRotation(t *testing.T) {
	store := newMemoryStore()
	refresher := &refreshingProvider{
		fixedProvider:   fixedProvider{name: "github", configured: true},
		expectedRefresh: "refresh-old",
		result: provider.Token{
			AccessToken:  "access-new",
			RefreshToken: "refresh-new",
			ExpiresAt:    func() *time.Time { value := time.Now().Add(8 * time.Hour); return &value }(),
		},
	}
	service, err := New(store, []provider.Client{refresher}, []byte("01234567890123456789012345678901"), true)
	if err != nil {
		t.Fatal(err)
	}
	access, err := service.encrypt([]byte("access-old"))
	if err != nil {
		t.Fatal(err)
	}
	refresh, err := service.encrypt([]byte("refresh-old"))
	if err != nil {
		t.Fatal(err)
	}
	expired := time.Now().Add(-time.Minute)
	store.credentials["local-user:github"] = StoredCredential{
		ProviderUserID: "42",
		Account:        "tester",
		AccessToken:    access,
		RefreshToken:   refresh,
		ExpiresAt:      &expired,
	}

	token, err := service.AccessToken(context.Background(), "local-user", "github")
	if err != nil {
		t.Fatal(err)
	}
	if refresher.calls != 1 || token.AccessToken != "access-new" || token.RefreshToken != "refresh-new" {
		t.Fatalf("calls=%d token=%+v", refresher.calls, token)
	}
	stored := store.credentials["local-user:github"]
	if stored.ExpiresAt == nil || !stored.ExpiresAt.After(time.Now().Add(7*time.Hour)) {
		t.Fatalf("stored expiry=%v", stored.ExpiresAt)
	}
	plainAccess, err := Decrypt(stored.AccessToken, []byte("01234567890123456789012345678901"))
	if err != nil || string(plainAccess) != "access-new" {
		t.Fatalf("stored access=(%q,%v)", plainAccess, err)
	}
	plainRefresh, err := Decrypt(stored.RefreshToken, []byte("01234567890123456789012345678901"))
	if err != nil || string(plainRefresh) != "refresh-new" {
		t.Fatalf("stored refresh=(%q,%v)", plainRefresh, err)
	}
}

func TestAccessTokenRequiresReauthorizationWhenRefreshIsRejected(t *testing.T) {
	store := newMemoryStore()
	refresher := &refreshingProvider{
		fixedProvider:   fixedProvider{name: "github", configured: true},
		expectedRefresh: "refresh-old",
		err:             provider.ErrUnauthorized,
	}
	service, err := New(store, []provider.Client{refresher}, []byte("01234567890123456789012345678901"), true)
	if err != nil {
		t.Fatal(err)
	}
	access, _ := service.encrypt([]byte("access-old"))
	refresh, _ := service.encrypt([]byte("refresh-old"))
	expired := time.Now().Add(-time.Minute)
	store.credentials["local-user:github"] = StoredCredential{AccessToken: access, RefreshToken: refresh, ExpiresAt: &expired}

	_, err = service.AccessToken(context.Background(), "local-user", "github")
	if !errors.Is(err, ErrReauthorizationRequired) {
		t.Fatalf("error=%v, want ErrReauthorizationRequired", err)
	}
}

func TestLinkingAllProvidersDoesNotCreateLoginSessionAndSavesCiphertext(t *testing.T) {
	store := newMemoryStore()
	store.users["local-user"] = User{ID: "local-user", Username: "alice"}
	clients := []provider.Client{
		fixedProvider{"gitlab", true},
		fixedProvider{"github", true},
		fixedProvider{"gitee", true},
	}
	service, err := New(store, clients, []byte("01234567890123456789012345678901"), true)
	if err != nil {
		t.Fatal(err)
	}
	for _, name := range []string{"gitlab", "github", "gitee"} {
		_, state, err := service.StartLink(context.Background(), name, "https://example.test/callback", "local-user")
		if err != nil {
			t.Fatal(err)
		}
		account, err := service.CompleteLink(context.Background(), name, "code", state, "https://example.test/callback", "local-user")
		if err != nil || account != "tester" {
			t.Fatalf("%s link=(%q,%v)", name, account, err)
		}
		credential := store.credentials["local-user:"+name]
		if len(credential.AccessToken) == 0 || strings.Contains(string(credential.AccessToken), "oauth-access") {
			t.Fatalf("%s credential was not encrypted: %q", name, credential.AccessToken)
		}
	}
	if len(store.sessions) != 0 {
		t.Fatalf("linking created %d sessions", len(store.sessions))
	}
}
