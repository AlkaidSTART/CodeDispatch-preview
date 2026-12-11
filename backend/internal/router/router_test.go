package router_test

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"codedispatch-preview/internal/auth"
	"codedispatch-preview/internal/config"
	"codedispatch-preview/internal/middleware"
	"codedispatch-preview/internal/model"
	"codedispatch-preview/internal/provider"
	"codedispatch-preview/internal/router"
	"codedispatch-preview/internal/service"
	"codedispatch-preview/pkg/response"
)

func newTestRouter() http.Handler {
	cfg := &config.Config{
		Server: config.ServerConfig{
			Mode:             "test",
			CORSAllowOrigins: []string{"http://localhost:5173"},
		},
		GitLab: config.GitLabConfig{BaseURL: "https://gitlab.example", OAuthClientID: "test-client", OAuthClientSecret: "test-secret"},
		GitHub: config.OAuthProviderConfig{ClientID: "github-client", ClientSecret: "github-secret", BaseURL: "https://api.github.com"},
		Gitee:  config.OAuthProviderConfig{ClientID: "gitee-client", ClientSecret: "gitee-secret", BaseURL: "https://gitee.com/api/v5"},
		Auth:   config.AuthConfig{EncryptionKey: "12345678901234567890123456789012", FrontendURL: "http://localhost:5173", BackendURL: "http://localhost:8080"},
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	return router.New(cfg, logger, service.New(newTestStore(), nil, cfg))
}

type testStore struct {
	users     map[string]auth.User
	usernames map[string]string
	passwords map[string]string
}

func newTestStore() *testStore {
	return &testStore{users: map[string]auth.User{}, usernames: map[string]string{}, passwords: map[string]string{}}
}

func (s *testStore) ListRepositories(context.Context, string) ([]model.Repository, error) {
	return []model.Repository{}, nil
}
func (s *testStore) CreateRepository(context.Context, model.Repository) (model.Repository, error) {
	return model.Repository{}, nil
}
func (s *testStore) UpsertRepositories(context.Context, string, []model.Repository) ([]model.RepositoryUpsertResult, error) {
	return []model.RepositoryUpsertResult{}, nil
}
func (s *testStore) ListIssuePlans(context.Context, string, string, int, int) ([]model.IssuePlan, error) {
	return []model.IssuePlan{}, nil
}
func (s *testStore) ListIssuePlansByProvider(context.Context, string, string, string, int, int) ([]model.IssuePlan, error) {
	return []model.IssuePlan{}, nil
}
func (s *testStore) GetIssuePlan(context.Context, string, string) (model.IssuePlan, error) {
	return model.IssuePlan{}, service.ErrNotFound
}
func (s *testStore) ImportIssue(context.Context, model.IssuePlan) (model.IssuePlan, bool, error) {
	return model.IssuePlan{}, false, nil
}
func (s *testStore) ImportedIssueNumbers(context.Context, string, string, string) ([]int, error) {
	return []int{}, nil
}
func (s *testStore) UpdateIssueSource(context.Context, string, string, string, string, []string, time.Time, time.Time) (model.IssuePlan, error) {
	return model.IssuePlan{}, service.ErrNotFound
}
func (s *testStore) ListIssuePlansForSourceSync(context.Context, string, time.Time, int) ([]model.IssuePlan, error) {
	return []model.IssuePlan{}, nil
}
func (s *testStore) SaveWorkflowLayout(context.Context, string, string, int, []model.Subtask) (model.IssuePlan, error) {
	return model.IssuePlan{}, service.ErrNotFound
}
func (s *testStore) ListCredentials(context.Context, string) ([]auth.Credential, error) {
	return []auth.Credential{}, nil
}
func (s *testStore) SaveOAuthState(context.Context, string, string, string, string, time.Time) error {
	return nil
}
func (s *testStore) ConsumeOAuthState(context.Context, string, string) (string, string, error) {
	return "", "", auth.ErrInvalidState
}
func (s *testStore) CreateUser(_ context.Context, id, username, passwordHash string) (auth.User, error) {
	if _, exists := s.usernames[strings.ToLower(username)]; exists {
		return auth.User{}, auth.ErrUsernameTaken
	}
	user := auth.User{ID: id, Username: strings.ToLower(username)}
	s.users[id] = user
	s.usernames[user.Username] = id
	s.passwords[id] = passwordHash
	return user, nil
}

func (s *testStore) UserCredentialsByUsername(_ context.Context, username string) (auth.User, string, error) {
	id, ok := s.usernames[strings.ToLower(strings.TrimSpace(username))]
	if !ok {
		return auth.User{}, "", auth.ErrInvalidCredentials
	}
	return s.users[id], s.passwords[id], nil
}
func (s *testStore) SaveCredential(context.Context, string, string, provider.Identity, []byte, []byte, *time.Time) error {
	return nil
}
func (s *testStore) CreateSession(context.Context, string, string, time.Time) error { return nil }
func (s *testStore) UserBySession(context.Context, string) (auth.User, error) {
	return auth.User{ID: "test-user", Username: "tester"}, nil
}
func (s *testStore) DeleteSession(context.Context, string) error              { return nil }
func (s *testStore) DisconnectProvider(context.Context, string, string) error { return nil }
func (s *testStore) GetCredential(context.Context, string, string) (auth.StoredCredential, error) {
	return auth.StoredCredential{}, auth.ErrNotConfigured
}
func (s *testStore) DeleteRepository(context.Context, string, string) error { return nil }
func (s *testStore) InboxSummary(context.Context, string) (model.InboxSummary, error) {
	return model.InboxSummary{}, nil
}
func (s *testStore) RunsSummary(context.Context, string, int) (model.RunsSummary, error) {
	return model.RunsSummary{ActiveRuns: []model.ActiveRun{}}, nil
}

func TestHealthz(t *testing.T) {
	r := newTestRouter()

	req := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", rec.Code)
	}
	if rec.Header().Get(middleware.RequestIDHeader) == "" {
		t.Fatalf("expected %s response header to be set", middleware.RequestIDHeader)
	}

	var env response.Envelope
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}
	if env.Code != 0 {
		t.Fatalf("expected code 0, got %d", env.Code)
	}
}

func TestPing(t *testing.T) {
	r := newTestRouter()

	req := httptest.NewRequest(http.MethodGet, "/api/v1/ping", nil)
	req.Header.Set(middleware.RequestIDHeader, "test-req-123")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", rec.Code)
	}
	if got := rec.Header().Get(middleware.RequestIDHeader); got != "test-req-123" {
		t.Fatalf("expected request id test-req-123, got %q", got)
	}
}

func TestPageReadEndpoints(t *testing.T) {
	r := newTestRouter()
	for _, path := range []string{"/api/v1/inbox", "/api/v1/issues", "/api/v1/repos", "/api/v1/runs", "/api/v1/settings"} {
		t.Run(path, func(t *testing.T) {
			req := httptest.NewRequest(http.MethodGet, path, nil)
			req.AddCookie(&http.Cookie{Name: "codedispatch_session", Value: "test-session"})
			rec := httptest.NewRecorder()
			r.ServeHTTP(rec, req)
			if rec.Code != http.StatusOK {
				t.Fatalf("GET %s status = %d body=%s", path, rec.Code, rec.Body.String())
			}
			var env response.Envelope
			if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
				t.Fatalf("decode envelope: %v", err)
			}
			if env.Code != 0 {
				t.Fatalf("GET %s code = %d", path, env.Code)
			}
			if path == "/api/v1/settings" && (strings.Contains(rec.Body.String(), "GITLAB_ADMIN_TOKEN") || strings.Contains(rec.Body.String(), "DATABASE_DSN")) {
				t.Fatalf("settings leaked secret configuration: %s", rec.Body.String())
			}
		})
	}
}

func TestIssueAndRepositoryInputErrors(t *testing.T) {
	r := newTestRouter()
	for _, test := range []struct {
		method, path, body string
		want               int
	}{
		{http.MethodGet, "/api/v1/issues?status=UNKNOWN", "", http.StatusBadRequest},
		{http.MethodGet, "/api/v1/issues?limit=101", "", http.StatusBadRequest},
		{http.MethodGet, "/api/v1/issues/101", "", http.StatusNotFound},
		{http.MethodPost, "/api/v1/issues/refresh-state?limit=101", "", http.StatusBadRequest},
		{http.MethodPost, "/api/v1/issues/missing/refresh-state", "", http.StatusNotFound},
		{http.MethodGet, "/api/v1/issues/missing/labels", "", http.StatusNotFound},
		{http.MethodPut, "/api/v1/issues/missing/labels", `{}`, http.StatusBadRequest},
		{http.MethodPut, "/api/v1/issues/missing/labels", `{"labels":[]}`, http.StatusNotFound},
		{http.MethodPut, "/api/v1/issues/101/plan", `{"subtasks":[]}`, http.StatusBadRequest},
		{http.MethodPut, "/api/v1/issues/101/plan", `{"expected_revision":0,"subtasks":[]}`, http.StatusNotFound},
		{http.MethodPut, "/api/v1/issues/101/plan", `{"expected_revision":0,"subtasks":[{"title":"Task","execution_wave":0,"sort_order":0}]}`, http.StatusBadRequest},
		{http.MethodPost, "/api/v1/issues/import", `{"project_path":"group/issues","iid":0}`, http.StatusBadRequest},
		{http.MethodPost, "/api/v1/repos", `{"kind":"unknown","project_path":"group/repo"}`, http.StatusBadRequest},
		{http.MethodGet, "/api/v1/repos/missing", "", http.StatusNotFound},
		{http.MethodGet, "/api/v1/repos/missing/issues?page=0", "", http.StatusBadRequest},
		{http.MethodGet, "/api/v1/repos/missing/pulls?per_page=101", "", http.StatusBadRequest},
		{http.MethodPost, "/api/v1/repos/missing/issues/import", `{"issue_iids":[]}`, http.StatusBadRequest},
		{http.MethodGet, "/api/v1/repos/candidates?provider=unknown", "", http.StatusBadRequest},
		{http.MethodPost, "/api/v1/repos/batch", `{"provider":"gitlab","repositories":[]}`, http.StatusBadRequest},
		{http.MethodPost, "/api/v1/repos/batch", `{"provider":"gitlab","repositories":[{"project_path":"group/repo","purposes":["unknown"]}]}`, http.StatusBadRequest},
	} {
		t.Run(test.method+" "+test.path, func(t *testing.T) {
			req := httptest.NewRequest(test.method, test.path, strings.NewReader(test.body))
			req.AddCookie(&http.Cookie{Name: "codedispatch_session", Value: "test-session"})
			req.Header.Set("Origin", "http://localhost:5173")
			if test.body != "" {
				req.Header.Set("Content-Type", "application/json")
			}
			rec := httptest.NewRecorder()
			r.ServeHTTP(rec, req)
			if rec.Code != test.want {
				t.Fatalf("status = %d, want %d; body=%s", rec.Code, test.want, rec.Body.String())
			}
		})
	}
}

func TestMutatingRoutesRejectCrossOriginRequests(t *testing.T) {
	r := newTestRouter()
	req := httptest.NewRequest(http.MethodPost, "/api/v1/issues/import", strings.NewReader(`{"provider":"github","project_path":"team/issues","iid":1}`))
	req.AddCookie(&http.Cookie{Name: "codedispatch_session", Value: "test-session"})
	req.Header.Set("Origin", "https://attacker.example")
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("cross-origin write status=%d, body=%s", rec.Code, rec.Body.String())
	}
}

func TestLinkedProviderOAuthStartReturnsAuthorizationURL(t *testing.T) {
	r := newTestRouter()
	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/github/start", nil)
	req.AddCookie(&http.Cookie{Name: "codedispatch_session", Value: "test-session"})
	req.Header.Set("Origin", "http://localhost:5173")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusOK {
		t.Fatalf("OAuth start status=%d body=%s", rec.Code, rec.Body.String())
	}
	var env struct {
		Data struct {
			AuthorizationURL string `json:"authorization_url"`
		} `json:"data"`
	}
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatal(err)
	}
	if !strings.HasPrefix(env.Data.AuthorizationURL, "https://github.com/login/oauth/authorize?") || !strings.Contains(env.Data.AuthorizationURL, "redirect_uri=http%3A%2F%2Flocalhost%3A8080%2Fapi%2Fv1%2Fauth%2Fgithub%2Fcallback") {
		t.Fatalf("authorization URL=%q", env.Data.AuthorizationURL)
	}
	stateCookie := ""
	for _, cookie := range rec.Result().Cookies() {
		if cookie.Name == "codedispatch_oauth_state" {
			stateCookie = cookie.Value
			if !cookie.HttpOnly || cookie.MaxAge != 600 {
				t.Fatalf("OAuth state cookie not protected/expiring: %+v", cookie)
			}
		}
	}
	if stateCookie == "" {
		t.Fatal("OAuth state cookie missing")
	}
}

func TestLocalRegistrationLoginAndOAuthLoginRemoval(t *testing.T) {
	r := newTestRouter()
	register := httptest.NewRequest(http.MethodPost, "/api/v1/auth/register", strings.NewReader(`{"username":"alice","password":"correct-horse"}`))
	register.Header.Set("Origin", "http://localhost:5173")
	register.Header.Set("Content-Type", "application/json")
	registerRec := httptest.NewRecorder()
	r.ServeHTTP(registerRec, register)
	if registerRec.Code != http.StatusCreated {
		t.Fatalf("register status=%d body=%s", registerRec.Code, registerRec.Body.String())
	}
	foundSession := false
	for _, cookie := range registerRec.Result().Cookies() {
		if cookie.Name == "codedispatch_session" && cookie.Value != "" && cookie.HttpOnly {
			foundSession = true
		}
	}
	if !foundSession {
		t.Fatal("register did not issue an HttpOnly session cookie")
	}

	login := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", strings.NewReader(`{"username":"ALICE","password":"correct-horse"}`))
	login.Header.Set("Origin", "http://localhost:5173")
	login.Header.Set("Content-Type", "application/json")
	loginRec := httptest.NewRecorder()
	r.ServeHTTP(loginRec, login)
	if loginRec.Code != http.StatusOK {
		t.Fatalf("login status=%d body=%s", loginRec.Code, loginRec.Body.String())
	}

	duplicate := httptest.NewRequest(http.MethodPost, "/api/v1/auth/register", strings.NewReader(`{"username":"ALICE","password":"another-password"}`))
	duplicate.Header.Set("Origin", "http://localhost:5173")
	duplicate.Header.Set("Content-Type", "application/json")
	duplicateRec := httptest.NewRecorder()
	r.ServeHTTP(duplicateRec, duplicate)
	if duplicateRec.Code != http.StatusConflict {
		t.Fatalf("duplicate status=%d body=%s", duplicateRec.Code, duplicateRec.Body.String())
	}

	oldLogin := httptest.NewRequest(http.MethodGet, "/api/v1/auth/gitlab/start", nil)
	oldLoginRec := httptest.NewRecorder()
	r.ServeHTTP(oldLoginRec, oldLogin)
	if oldLoginRec.Code != http.StatusNotFound {
		t.Fatalf("legacy OAuth login route status=%d body=%s", oldLoginRec.Code, oldLoginRec.Body.String())
	}
}

func TestLocalAuthRejectsCrossOriginRequests(t *testing.T) {
	r := newTestRouter()
	req := httptest.NewRequest(http.MethodPost, "/api/v1/auth/login", strings.NewReader(`{"username":"alice","password":"correct-horse"}`))
	req.Header.Set("Origin", "https://attacker.example")
	req.Header.Set("Content-Type", "application/json")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)
	if rec.Code != http.StatusForbidden {
		t.Fatalf("cross-origin login status=%d body=%s", rec.Code, rec.Body.String())
	}
}
