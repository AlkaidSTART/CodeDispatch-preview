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
	credentials map[string][]byte
	users       map[string]User
	sessions    map[string]User
}

func newMemoryStore() *memoryStore {
	return &memoryStore{states: map[string]struct {
		provider, purpose, user string
		expires                 time.Time
	}{}, credentials: map[string][]byte{}, users: map[string]User{}, sessions: map[string]User{}}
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
func (s *memoryStore) UpsertUser(_ context.Context, identity provider.Identity) (User, error) {
	item := User{ID: identity.ID, GitLabUserID: identity.ID, Username: identity.Username, Email: identity.Email}
	s.users[item.ID] = item
	return item, nil
}
func (s *memoryStore) SaveCredential(_ context.Context, user, p string, _ provider.Identity, access, refresh []byte, _ *time.Time) error {
	s.credentials[user+":"+p] = append([]byte(nil), access...)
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
func (s *memoryStore) GetCredential(_ context.Context, user, p string) ([]byte, error) {
	item, ok := s.credentials[user+":"+p]
	if !ok {
		return nil, ErrNotConfigured
	}
	return item, nil
}
func (s *memoryStore) DisconnectProvider(context.Context, string, string) error { return nil }
func (s *memoryStore) DeleteRepository(context.Context, string, string) error   { return nil }

type fixedProvider struct {
	name       string
	configured bool
}

func (p fixedProvider) Name() string     { return p.name }
func (p fixedProvider) Configured() bool { return p.configured }
func (p fixedProvider) AuthorizationURL(state, redirect string) string {
	return redirect + "?state=" + state
}
func (p fixedProvider) ExchangeCode(context.Context, string, string) (provider.Token, error) {
	return provider.Token{AccessToken: "oauth-access"}, nil
}
func (p fixedProvider) CurrentUser(context.Context, provider.Token) (provider.Identity, error) {
	return provider.Identity{ID: "42", Username: "tester"}, nil
}
func (p fixedProvider) GetProject(context.Context, provider.Token, string) (provider.Project, error) {
	return provider.Project{}, provider.ErrUnavailable
}
func (p fixedProvider) GetIssue(context.Context, provider.Token, string, int) (provider.Issue, error) {
	return provider.Issue{}, provider.ErrUnavailable
}

func TestOAuthStateIsProviderBoundAndOneTime(t *testing.T) {
	store := newMemoryStore()
	service, err := New(store, []provider.Client{fixedProvider{"gitlab", true}}, []byte("01234567890123456789012345678901"), true)
	if err != nil {
		t.Fatal(err)
	}
	_, state, err := service.Start(context.Background(), "gitlab", "https://example.test/callback", "")
	if err != nil {
		t.Fatal(err)
	}
	if _, _, _, err := service.Complete(context.Background(), "github", "code", state, "https://example.test/callback", ""); !errors.Is(err, ErrNotConfigured) {
		t.Fatalf("unknown provider error=%v", err)
	}
	if _, _, _, err := service.Complete(context.Background(), "gitlab", "code", state, "https://example.test/callback", ""); err != nil {
		t.Fatalf("Complete() error=%v", err)
	}
	if _, _, _, err := service.Complete(context.Background(), "gitlab", "code", state, "https://example.test/callback", ""); !errors.Is(err, ErrInvalidState) {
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

func TestLinkingProviderDoesNotCreateLoginSessionAndSavesCiphertext(t *testing.T) {
	store := newMemoryStore()
	store.users["gitlab-user"] = User{ID: "gitlab-user", GitLabUserID: "42", Username: "tester"}
	clients := []provider.Client{fixedProvider{"gitlab", true}, fixedProvider{"github", true}}
	service, err := New(store, clients, []byte("01234567890123456789012345678901"), true)
	if err != nil {
		t.Fatal(err)
	}
	_, state, err := service.Start(context.Background(), "github", "https://example.test/callback", "gitlab-user")
	if err != nil {
		t.Fatal(err)
	}
	if _, _, _, err := service.Complete(context.Background(), "github", "code", state, "https://example.test/callback", "another-user"); !errors.Is(err, ErrInvalidState) {
		t.Fatalf("mismatched link owner error=%v", err)
	}
	_, state, err = service.Start(context.Background(), "github", "https://example.test/callback", "gitlab-user")
	if err != nil {
		t.Fatal(err)
	}
	user, session, account, err := service.Complete(context.Background(), "github", "code", state, "https://example.test/callback", "gitlab-user")
	if err != nil {
		t.Fatal(err)
	}
	if user.ID != "gitlab-user" || session != "" || account != "tester" {
		t.Fatalf("link result=(%+v,%q,%q)", user, session, account)
	}
	ciphertext := store.credentials["gitlab-user:github"]
	if len(ciphertext) == 0 || strings.Contains(string(ciphertext), "oauth-access") {
		t.Fatalf("credential was not encrypted: %q", ciphertext)
	}
	if len(store.sessions) != 0 {
		t.Fatalf("linking created %d sessions", len(store.sessions))
	}
}
