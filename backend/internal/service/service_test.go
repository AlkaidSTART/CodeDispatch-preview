package service

import (
	"context"
	"crypto/aes"
	"crypto/cipher"
	"crypto/rand"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"codedispatch-preview/internal/auth"
	"codedispatch-preview/internal/config"
	"codedispatch-preview/internal/model"
	"codedispatch-preview/internal/provider"
	"codedispatch-preview/internal/repository"
)

const testEncryptionKey = "01234567890123456789012345678901"

type storedOAuthState struct {
	provider, purpose, userID string
	expires                   time.Time
}

type storedCredential struct {
	providerUserID, account string
	access, refresh         []byte
	expiresAt               *time.Time
}

type memoryStore struct {
	repositories []model.Repository
	plans        map[string]model.IssuePlan
	imported     map[string]string
	states       map[string]storedOAuthState
	users        map[string]auth.User
	passwords    map[string]string
	sessions     map[string]string
	credentials  map[string]storedCredential
}

func (s *memoryStore) ListRepositories(_ context.Context, ownerID string) ([]model.Repository, error) {
	items := make([]model.Repository, 0, len(s.repositories))
	for _, item := range s.repositories {
		if item.OwnerID == ownerID {
			items = append(items, item)
		}
	}
	return items, nil
}
func (s *memoryStore) CreateRepository(_ context.Context, item model.Repository) (model.Repository, error) {
	for _, existing := range s.repositories {
		if existing.OwnerID == item.OwnerID && existing.Provider == item.Provider && existing.ProjectPath == item.ProjectPath {
			return model.Repository{}, repository.ErrConflict
		}
	}
	s.repositories = append(s.repositories, item)
	return item, nil
}
func (s *memoryStore) UpsertRepositories(_ context.Context, ownerID string, items []model.Repository) ([]model.RepositoryUpsertResult, error) {
	results := make([]model.RepositoryUpsertResult, 0, len(items))
	for _, item := range items {
		item.OwnerID = ownerID
		found := false
		for index := range s.repositories {
			existing := s.repositories[index]
			if existing.OwnerID == ownerID && existing.Provider == item.Provider && (existing.ProjectPath == item.ProjectPath || (item.ProviderProjectID != "" && existing.ProviderProjectID == item.ProviderProjectID)) {
				item.ID = existing.ID
				s.repositories[index] = item
				results = append(results, model.RepositoryUpsertResult{Repository: item, Created: false})
				found = true
				break
			}
		}
		if !found {
			s.repositories = append(s.repositories, item)
			results = append(results, model.RepositoryUpsertResult{Repository: item, Created: true})
		}
	}
	return results, nil
}
func (s *memoryStore) ListIssuePlans(_ context.Context, ownerID, status string, limit, offset int) ([]model.IssuePlan, error) {
	return s.listIssuePlans(ownerID, "", status, limit, offset), nil
}
func (s *memoryStore) ListIssuePlansByProvider(_ context.Context, ownerID, providerName, status string, limit, offset int) ([]model.IssuePlan, error) {
	return s.listIssuePlans(ownerID, providerName, status, limit, offset), nil
}
func (s *memoryStore) listIssuePlans(ownerID, providerName, status string, limit, offset int) []model.IssuePlan {
	items := make([]model.IssuePlan, 0)
	for _, item := range s.plans {
		if item.OwnerID == ownerID && (providerName == "" || item.Provider == providerName) && (status == "" || item.Status == status) {
			items = append(items, item)
		}
	}
	if offset >= len(items) {
		return []model.IssuePlan{}
	}
	items = items[offset:]
	if len(items) > limit {
		items = items[:limit]
	}
	return items
}
func (s *memoryStore) GetIssuePlan(_ context.Context, _ string, id string) (model.IssuePlan, error) {
	item, ok := s.plans[id]
	if !ok {
		return model.IssuePlan{}, repository.ErrNotFound
	}
	return item, nil
}
func (s *memoryStore) ImportIssue(_ context.Context, item model.IssuePlan) (model.IssuePlan, bool, error) {
	key := fmt.Sprintf("%s|%s|%s|%d", item.OwnerID, item.Provider, item.ProviderProjectID, item.IssueIID)
	if id, ok := s.imported[key]; ok {
		return s.plans[id], false, nil
	}
	s.imported[key] = item.ID
	s.plans[item.ID] = item
	return item, true, nil
}
func (s *memoryStore) ImportedIssueNumbers(_ context.Context, ownerID, providerName, projectPath string) ([]int, error) {
	numbers := make([]int, 0)
	for _, item := range s.plans {
		if item.OwnerID == ownerID && item.Provider == providerName && item.ProjectPath == projectPath {
			numbers = append(numbers, item.IssueIID)
		}
	}
	return numbers, nil
}
func (s *memoryStore) UpdateIssueSource(_ context.Context, ownerID, id, state, stateReason string, labels []string, sourceUpdatedAt, syncedAt time.Time) (model.IssuePlan, error) {
	plan, ok := s.plans[id]
	if !ok || plan.OwnerID != ownerID {
		return model.IssuePlan{}, repository.ErrNotFound
	}
	plan.GitLabState = state
	plan.StateReason = stateReason
	plan.Labels = append([]string(nil), labels...)
	if plan.Labels == nil {
		plan.Labels = []string{}
	}
	if sourceUpdatedAt.IsZero() {
		plan.SourceUpdatedAt = nil
	} else {
		value := sourceUpdatedAt
		plan.SourceUpdatedAt = &value
	}
	value := syncedAt
	plan.SourceSyncedAt = &value
	s.plans[id] = plan
	return plan, nil
}
func (s *memoryStore) ListIssuePlansForSourceSync(_ context.Context, ownerID string, staleBefore time.Time, limit int) ([]model.IssuePlan, error) {
	items := make([]model.IssuePlan, 0)
	for _, plan := range s.plans {
		if ownerID != "" && plan.OwnerID != ownerID {
			continue
		}
		if plan.Status == "COMPLETED" || plan.Status == "CANCELLED" {
			continue
		}
		if plan.SourceSyncedAt != nil && !plan.SourceSyncedAt.Before(staleBefore) {
			continue
		}
		items = append(items, plan)
		if len(items) == limit {
			break
		}
	}
	return items, nil
}
func (s *memoryStore) SaveWorkflowLayout(_ context.Context, _ string, id string, revision int, tasks []model.Subtask) (model.IssuePlan, error) {
	plan, ok := s.plans[id]
	if !ok {
		return model.IssuePlan{}, repository.ErrNotFound
	}
	if plan.WorkflowRevision != revision {
		return model.IssuePlan{}, repository.ErrConflict
	}
	plan.Subtasks = tasks
	plan.WorkflowRevision++
	s.plans[id] = plan
	return plan, nil
}
func (s *memoryStore) ListCredentials(_ context.Context, userID string) ([]auth.Credential, error) {
	items := make([]auth.Credential, 0)
	for key, value := range s.credentials {
		if strings.HasPrefix(key, userID+"|") {
			items = append(items, auth.Credential{Provider: strings.TrimPrefix(key, userID+"|"), ProviderUserID: value.providerUserID, Account: value.account})
		}
	}
	return items, nil
}
func (s *memoryStore) GetCredential(_ context.Context, userID, providerName string) (auth.StoredCredential, error) {
	credential, ok := s.credentials[userID+"|"+providerName]
	if !ok {
		return auth.StoredCredential{}, auth.ErrNotConfigured
	}
	return auth.StoredCredential{
		ProviderUserID: credential.providerUserID,
		Account:        credential.account,
		AccessToken:    append([]byte(nil), credential.access...),
		RefreshToken:   append([]byte(nil), credential.refresh...),
		ExpiresAt:      credential.expiresAt,
	}, nil
}
func (s *memoryStore) DeleteRepository(_ context.Context, userID, repoID string) error {
	for i, item := range s.repositories {
		if item.OwnerID == userID && item.ID == repoID {
			s.repositories = append(s.repositories[:i], s.repositories[i+1:]...)
			return nil
		}
	}
	return repository.ErrNotFound
}
func (s *memoryStore) DisconnectProvider(_ context.Context, userID, providerName string) error {
	delete(s.credentials, userID+"|"+providerName)
	return nil
}
func (s *memoryStore) InboxSummary(context.Context, string) (model.InboxSummary, error) {
	return model.InboxSummary{}, nil
}
func (s *memoryStore) RunsSummary(_ context.Context, _ string, cap int) (model.RunsSummary, error) {
	return model.RunsSummary{ConcurrencyCap: cap, ActiveRuns: []model.ActiveRun{}}, nil
}

func (s *memoryStore) SaveOAuthState(_ context.Context, stateHash, providerName, purpose, userID string, expires time.Time) error {
	s.states[stateHash] = storedOAuthState{provider: providerName, purpose: purpose, userID: userID, expires: expires}
	return nil
}
func (s *memoryStore) ConsumeOAuthState(_ context.Context, stateHash, providerName string) (string, string, error) {
	state, ok := s.states[stateHash]
	delete(s.states, stateHash)
	if !ok || state.provider != providerName || time.Now().After(state.expires) {
		return "", "", auth.ErrInvalidState
	}
	return state.userID, state.purpose, nil
}
func (s *memoryStore) CreateUser(_ context.Context, id, username, passwordHash string) (auth.User, error) {
	for _, user := range s.users {
		if strings.EqualFold(user.Username, username) {
			return auth.User{}, auth.ErrUsernameTaken
		}
	}
	user := auth.User{ID: id, Username: strings.ToLower(strings.TrimSpace(username))}
	s.users[user.ID] = user
	s.passwords[user.ID] = passwordHash
	return user, nil
}

func (s *memoryStore) UserCredentialsByUsername(_ context.Context, username string) (auth.User, string, error) {
	for _, user := range s.users {
		if strings.EqualFold(user.Username, username) {
			return user, s.passwords[user.ID], nil
		}
	}
	return auth.User{}, "", auth.ErrInvalidCredentials
}
func (s *memoryStore) SaveCredential(_ context.Context, userID, providerName string, identity provider.Identity, access, refresh []byte, expires *time.Time) error {
	s.credentials[userID+"|"+providerName] = storedCredential{
		providerUserID: identity.ID,
		account:        identity.Username,
		access:         append([]byte(nil), access...),
		refresh:        append([]byte(nil), refresh...),
		expiresAt:      expires,
	}
	return nil
}
func (s *memoryStore) CreateSession(_ context.Context, tokenHash, userID string, _ time.Time) error {
	s.sessions[tokenHash] = userID
	return nil
}
func (s *memoryStore) UserBySession(_ context.Context, tokenHash string) (auth.User, error) {
	userID, ok := s.sessions[tokenHash]
	if !ok {
		return auth.User{}, auth.ErrInvalidSession
	}
	return s.users[userID], nil
}
func (s *memoryStore) DeleteSession(_ context.Context, tokenHash string) error {
	delete(s.sessions, tokenHash)
	return nil
}

func configuredApp(t *testing.T, baseURL string) (*App, *memoryStore) {
	t.Helper()
	store := newMemoryStore()
	cfg := &config.Config{
		GitLab: config.GitLabConfig{BaseURL: baseURL, AdminToken: "admin-secret", OAuthClientID: "client-id", OAuthClientSecret: "client-secret"},
		GitHub: config.OAuthProviderConfig{ClientID: "github-client", ClientSecret: "github-secret", BaseURL: "https://api.github.com"},
		Gitee:  config.OAuthProviderConfig{ClientID: "gitee-client", ClientSecret: "gitee-secret", BaseURL: "https://gitee.com/api/v5"},
		LLM:    config.LLMConfig{BaseURL: "https://llm.internal", APIKey: "llm-secret", DefaultModel: "split-model"},
		Policy: config.PolicyConfig{MaxConcurrentRuns: 4, RunTimeoutSeconds: 900, AutoRetryCount: 2},
	}
	return New(store, NewGitLabClient(baseURL, cfg.GitLab.AdminToken), cfg), store
}

func newMemoryStore() *memoryStore {
	return &memoryStore{plans: map[string]model.IssuePlan{}, imported: map[string]string{}, states: map[string]storedOAuthState{}, users: map[string]auth.User{}, passwords: map[string]string{}, sessions: map[string]string{}, credentials: map[string]storedCredential{}}
}

func encryptTestToken(t *testing.T, value string) []byte {
	t.Helper()
	block, err := aes.NewCipher([]byte(testEncryptionKey))
	if err != nil {
		t.Fatal(err)
	}
	gcm, err := cipher.NewGCM(block)
	if err != nil {
		t.Fatal(err)
	}
	nonce := make([]byte, gcm.NonceSize())
	if _, err := io.ReadFull(rand.Reader, nonce); err != nil {
		t.Fatal(err)
	}
	return append(nonce, gcm.Seal(nil, nonce, []byte(value), nil)...)
}

func configuredProvider(t *testing.T, app *App, store *memoryStore, name, apiURL string, client *http.Client) context.Context {
	t.Helper()
	var oauthURL string
	switch name {
	case "github":
		oauthURL = "https://github.com"
	case "gitee":
		oauthURL = "https://gitee.com"
	default:
		oauthURL = apiURL
	}
	return configuredProviderWithOAuth(t, app, store, name, apiURL, oauthURL, client)
}

func configuredProviderWithOAuth(t *testing.T, app *App, store *memoryStore, name, apiURL, oauthURL string, client *http.Client) context.Context {
	t.Helper()
	app.providers[name] = provider.NewTestClient(name, apiURL, oauthURL, "client-id", "client-secret", client)
	key, err := auth.EncryptionKey(testEncryptionKey)
	if err != nil {
		t.Fatal(err)
	}
	app.auth, err = auth.New(store, app.ProviderClients(), key, false)
	if err != nil {
		t.Fatal(err)
	}
	store.credentials["user-1|"+name] = storedCredential{providerUserID: "provider-user", account: "linked-user", access: encryptTestToken(t, "provider-token")}
	return auth.WithUserID(context.Background(), "user-1")
}

func TestGitLabClientFetchesEncodedProjectAndUsesPrivateTokenHeader(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.EscapedPath() != "/api/v4/projects/group%2Fissues" {
			t.Errorf("unexpected path: %s", r.URL.EscapedPath())
		}
		if got := r.Header.Get("PRIVATE-TOKEN"); got != "secret" {
			t.Errorf("unexpected token header %q", got)
		}
		_, _ = w.Write([]byte(`{"id":12,"path_with_namespace":"group/issues","name":"Issues","web_url":"https://gitlab/group/issues","http_url_to_repo":"https://gitlab/group/issues.git","default_branch":"main"}`))
	}))
	defer server.Close()

	project, err := NewGitLabClient(server.URL, "secret").GetProject(context.Background(), "group/issues")
	if err != nil {
		t.Fatalf("GetProject() error = %v", err)
	}
	if project.ID != 12 || project.Path != "group/issues" || project.DefaultBranch != "main" {
		t.Fatalf("unexpected project: %+v", project)
	}
}

func TestGitLabClientMapsHTTPFailures(t *testing.T) {
	for _, test := range []struct {
		name   string
		status int
		want   error
	}{
		{name: "not found", status: http.StatusNotFound, want: ErrGitLabNotFound},
		{name: "unauthorized", status: http.StatusUnauthorized, want: ErrGitLabUnavailable},
		{name: "server error", status: http.StatusInternalServerError, want: ErrGitLabUnavailable},
	} {
		t.Run(test.name, func(t *testing.T) {
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) { w.WriteHeader(test.status) }))
			defer server.Close()
			_, err := NewGitLabClient(server.URL, "secret").GetProject(context.Background(), "group/repo")
			if !errors.Is(err, test.want) {
				t.Fatalf("GetProject() error = %v, want %v", err, test.want)
			}
		})
	}
}

func TestRegisterProviderRepositoryValidatesAndPersistsMetadata(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/repos/team/web" {
			t.Errorf("unexpected project path: %s", r.URL.Path)
		}
		_, _ = w.Write([]byte(`{"id":12,"full_name":"team/web","name":"Web","html_url":"https://github.com/team/web","clone_url":"https://github.com/team/web.git","default_branch":"main"}`))
	}))
	defer server.Close()
	app, store := configuredApp(t, "https://gitlab.internal")
	ctx := configuredProvider(t, app, store, "github", server.URL, server.Client())

	repo, err := app.RegisterProviderRepository(ctx, "github", "business", "team/web", "Portal", []string{"React"}, "node:22")
	if err != nil {
		t.Fatalf("RegisterProviderRepository() error = %v", err)
	}
	if repo.ProviderProjectID != "12" || repo.Provider != "github" || repo.DefaultBranch != "main" || repo.OwnerID != "user-1" || len(store.repositories) != 1 {
		t.Fatalf("repository metadata was not persisted: %+v", repo)
	}
}

func TestRegisterProviderRepositoryRejectsInvalidInputsBeforeCallingProvider(t *testing.T) {
	app, store := configuredApp(t, "http://127.0.0.1:1")
	ctx := configuredProvider(t, app, store, "github", "https://127.0.0.1:1", http.DefaultClient)
	for _, test := range []struct{ provider, kind, path string }{
		{"bitbucket", "business", "team/repo"},
		{"github", "other", "team/repo"},
		{"github", "business", "../private"},
		{"github", "issue", "team/repo?private=true"},
	} {
		_, err := app.RegisterProviderRepository(ctx, test.provider, test.kind, test.path, "", nil, "")
		if !errors.Is(err, ErrInvalid) {
			t.Errorf("RegisterProviderRepository(%q, %q, %q) error = %v", test.provider, test.kind, test.path, err)
		}
	}
}

func TestImportProviderIssueRequiresRegisteredSourceAndIsIdempotent(t *testing.T) {
	var calls int
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.URL.Path != "/repos/team/issues/issues/101" {
			t.Errorf("unexpected path: %s", r.URL.Path)
		}
		_, _ = w.Write([]byte(`{"number":101,"title":"Improve inbox","body":"Details","state":"open","html_url":"https://github.com/team/issues/issues/101"}`))
	}))
	defer server.Close()
	app, store := configuredApp(t, "https://gitlab.internal")
	ctx := configuredProvider(t, app, store, "github", server.URL, server.Client())
	store.repositories = append(store.repositories, model.Repository{ID: "issue-repo", OwnerID: "user-1", Kind: "issue", Provider: "github", ProjectPath: "team/issues", ProviderProjectID: "12"})

	first, created, err := app.ImportProviderIssue(ctx, "github", "team/issues", 101)
	if err != nil || !created {
		t.Fatalf("first ImportProviderIssue() = (%v, %v), want created", first, created)
	}
	second, created, err := app.ImportProviderIssue(ctx, "github", "team/issues", 101)
	if err != nil || created || second.ID != first.ID {
		t.Fatalf("second ImportProviderIssue() = (%v, %v), want existing", second, created)
	}
	if calls != 2 || len(store.plans) != 1 || first.Provider != "github" || first.ProviderProjectID != "12" || first.OwnerID != "user-1" {
		t.Fatalf("unexpected import result calls=%d plans=%d issue=%+v", calls, len(store.plans), first)
	}

	_, _, err = app.ImportProviderIssue(ctx, "github", "team/business", 101)
	if !errors.Is(err, ErrNotFound) {
		t.Fatalf("unregistered Issue project error = %v, want not found", err)
	}
}

func TestSettingsReportsConfigurationWithoutSecrets(t *testing.T) {
	app, _ := configuredApp(t, "https://gitlab.internal")
	payload, err := json.Marshal(app.Settings())
	if err != nil {
		t.Fatal(err)
	}
	data := string(payload)
	for _, secret := range []string{"admin-secret", "llm-secret", "DATABASE_DSN", "private-user", "private-pass"} {
		if strings.Contains(data, secret) {
			t.Errorf("settings response leaked %q: %s", secret, data)
		}
	}
	var settings model.Settings
	if err := json.Unmarshal(payload, &settings); err != nil {
		t.Fatal(err)
	}
	if len(settings.Providers) == 0 || !settings.Providers[0].Configured || !settings.LLM.Configured || settings.Policy.MaxConcurrentRuns != 4 {
		t.Fatalf("unexpected settings: %+v", settings)
	}
}

func TestSettingsRedactsURLCredentials(t *testing.T) {
	store := &memoryStore{plans: map[string]model.IssuePlan{}}
	cfg := &config.Config{
		GitLab: config.GitLabConfig{BaseURL: "https://git-user:git-pass@gitlab.internal", AdminToken: "token", OAuthClientID: "client-id", OAuthClientSecret: "client-secret"},
		LLM:    config.LLMConfig{BaseURL: "https://llm-user:llm-pass@gateway.internal/v1", APIKey: "key", DefaultModel: "model"},
	}
	app := New(store, NewGitLabClient(cfg.GitLab.BaseURL, cfg.GitLab.AdminToken), cfg)
	payload, err := json.Marshal(app.Settings())
	if err != nil {
		t.Fatal(err)
	}
	for _, secret := range []string{"git-user", "git-pass", "llm-user", "llm-pass"} {
		if strings.Contains(string(payload), secret) {
			t.Errorf("settings leaked URL credentials %q: %s", secret, payload)
		}
	}
}

func TestIssueStatusAndPaginationValidation(t *testing.T) {
	app, _ := configuredApp(t, "https://gitlab.internal")
	if _, err := app.ListIssuePlans(context.Background(), "UNKNOWN", 50, 0); !errors.Is(err, ErrInvalid) {
		t.Fatalf("invalid status error = %v", err)
	}
	if _, err := app.ListIssuePlans(context.Background(), "DRAFT", 101, 0); !errors.Is(err, ErrInvalid) {
		t.Fatalf("invalid limit error = %v", err)
	}
	if _, err := app.ListIssuePlans(context.Background(), "DRAFT", 10, -1); !errors.Is(err, ErrInvalid) {
		t.Fatalf("invalid offset error = %v", err)
	}
}

func TestListIssuePlansByProviderFiltersBeforePagination(t *testing.T) {
	app, store := configuredApp(t, "https://gitlab.internal")
	store.plans["github-1"] = model.IssuePlan{ID: "github-1", OwnerID: "user-1", Provider: "github", Status: "DRAFT"}
	store.plans["gitlab-1"] = model.IssuePlan{ID: "gitlab-1", OwnerID: "user-1", Provider: "gitlab", Status: "DRAFT"}
	store.plans["github-2"] = model.IssuePlan{ID: "github-2", OwnerID: "user-1", Provider: "github", Status: "DRAFT"}
	ctx := auth.WithUserID(context.Background(), "user-1")

	items, err := app.ListIssuePlansByProvider(ctx, "github", "DRAFT", 1, 1)
	if err != nil {
		t.Fatalf("ListIssuePlansByProvider() error = %v", err)
	}
	if len(items) != 1 || items[0].Provider != "github" {
		t.Fatalf("filtered page = %+v, want one GitHub plan", items)
	}
}

func TestSaveWorkflowLayoutValidatesAndChecksRevision(t *testing.T) {
	app, store := configuredApp(t, "https://gitlab.internal")
	store.plans["plan-id"] = model.IssuePlan{ID: "plan-id", WorkflowRevision: 3}

	tasks := []model.Subtask{
		{Title: "First", ExecutionWave: 1, SortOrder: 0},
		{Title: "Second", ExecutionWave: 2, SortOrder: 0},
	}
	saved, err := app.SaveWorkflowLayout(context.Background(), "plan-id", 3, tasks)
	if err != nil {
		t.Fatalf("SaveWorkflowLayout() error = %v", err)
	}
	if saved.WorkflowRevision != 4 || len(saved.Subtasks) != 2 {
		t.Fatalf("saved plan = %+v, want revision 4 with two subtasks", saved)
	}
	if _, err := app.SaveWorkflowLayout(context.Background(), "plan-id", 3, tasks); !errors.Is(err, repository.ErrConflict) {
		t.Fatalf("stale revision error = %v, want conflict", err)
	}
}

func TestSaveWorkflowLayoutRejectsInvalidWaveAndOrder(t *testing.T) {
	app, store := configuredApp(t, "https://gitlab.internal")
	store.plans["plan-id"] = model.IssuePlan{ID: "plan-id"}
	for _, test := range []struct {
		name  string
		tasks []model.Subtask
	}{
		{name: "wave gap", tasks: []model.Subtask{{Title: "Task", ExecutionWave: 2}}},
		{name: "order gap", tasks: []model.Subtask{{Title: "Task", ExecutionWave: 1, SortOrder: 1}}},
		{name: "duplicate order", tasks: []model.Subtask{{Title: "One", ExecutionWave: 1}, {Title: "Two", ExecutionWave: 1}}},
		{name: "duplicate id", tasks: []model.Subtask{{ID: "same", Title: "One", ExecutionWave: 1}, {ID: "same", Title: "Two", ExecutionWave: 2}}},
		{name: "missing title", tasks: []model.Subtask{{ExecutionWave: 1}}},
	} {
		t.Run(test.name, func(t *testing.T) {
			if _, err := app.SaveWorkflowLayout(context.Background(), "plan-id", 0, test.tasks); !errors.Is(err, ErrInvalid) {
				t.Fatalf("SaveWorkflowLayout() error = %v, want invalid", err)
			}
		})
	}
}

func TestRepositoryCandidatesMarkRegisteredRepositories(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/user/repos" {
			http.NotFound(w, r)
			return
		}
		if r.URL.Query().Get("page") == "1" {
			_, _ = w.Write([]byte(`[{"id":11,"full_name":"team/existing","name":"existing","html_url":"https://github.test/team/existing","clone_url":"https://github.test/team/existing.git","default_branch":"main"},{"id":12,"full_name":"team/new","name":"new","html_url":"https://github.test/team/new","clone_url":"https://github.test/team/new.git","default_branch":"main"}]`))
			return
		}
		_, _ = w.Write([]byte(`[]`))
	}))
	defer server.Close()

	app, store := configuredApp(t, "http://gitlab.test")
	ctx := configuredProvider(t, app, store, "github", server.URL, server.Client())
	store.repositories = append(store.repositories, model.Repository{ID: "repo-1", OwnerID: "user-1", Provider: "github", ProviderProjectID: "11", ProjectPath: "team/existing", Kind: "issue", Purposes: []string{"issue"}, Name: "existing"})

	items, err := app.ListProviderRepositoryCandidates(ctx, "github")
	if err != nil {
		t.Fatal(err)
	}
	if len(items) != 2 {
		t.Fatalf("items=%d", len(items))
	}
	byPath := map[string]model.RepositoryCandidate{}
	for _, item := range items {
		byPath[item.ProjectPath] = item
	}
	if !byPath["team/existing"].Registered || len(byPath["team/existing"].Purposes) != 1 || byPath["team/existing"].Purposes[0] != "issue" {
		t.Fatalf("existing candidate=%+v", byPath["team/existing"])
	}
	if byPath["team/new"].Registered || len(byPath["team/new"].Purposes) != 2 {
		t.Fatalf("new candidate=%+v", byPath["team/new"])
	}
}

func TestRepositoryCandidatesRefreshesUnauthorizedGitHubTokenAndRetries(t *testing.T) {
	apiCalls := 0
	refreshCalls := 0
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/login/oauth/access_token":
			refreshCalls++
			if err := r.ParseForm(); err != nil {
				t.Fatal(err)
			}
			if r.Form.Get("refresh_token") != "refresh-old" || r.Form.Get("grant_type") != "refresh_token" {
				t.Errorf("refresh form=%v", r.Form)
			}
			_, _ = w.Write([]byte(`{"access_token":"access-new","refresh_token":"refresh-new","expires_in":28800}`))
		case "/user/repos":
			apiCalls++
			if r.Header.Get("Authorization") == "Bearer access-old" {
				w.WriteHeader(http.StatusUnauthorized)
				_, _ = w.Write([]byte(`{"message":"Bad credentials"}`))
				return
			}
			if r.Header.Get("Authorization") != "Bearer access-new" {
				t.Errorf("authorization=%q", r.Header.Get("Authorization"))
			}
			if r.URL.Query().Get("page") == "1" {
				_, _ = w.Write([]byte(`[{"id":31,"full_name":"team/fresh","name":"fresh","html_url":"https://github.test/team/fresh","clone_url":"https://github.test/team/fresh.git","default_branch":"main"}]`))
				return
			}
			_, _ = w.Write([]byte(`[]`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	app, store := configuredApp(t, "http://gitlab.test")
	ctx := configuredProviderWithOAuth(t, app, store, "github", server.URL, server.URL, server.Client())
	expires := time.Now().Add(time.Hour)
	store.credentials["user-1|github"] = storedCredential{
		providerUserID: "provider-user",
		account:        "linked-user",
		access:         encryptTestToken(t, "access-old"),
		refresh:        encryptTestToken(t, "refresh-old"),
		expiresAt:      &expires,
	}

	items, err := app.ListProviderRepositoryCandidates(ctx, "github")
	if err != nil {
		t.Fatal(err)
	}
	if len(items) != 1 || items[0].ProjectPath != "team/fresh" {
		t.Fatalf("items=%+v", items)
	}
	if refreshCalls != 1 || apiCalls != 2 {
		t.Fatalf("refreshCalls=%d apiCalls=%d", refreshCalls, apiCalls)
	}
	stored := store.credentials["user-1|github"]
	plainAccess, err := auth.Decrypt(stored.access, []byte(testEncryptionKey))
	if err != nil || string(plainAccess) != "access-new" {
		t.Fatalf("stored access=(%q,%v)", plainAccess, err)
	}
	plainRefresh, err := auth.Decrypt(stored.refresh, []byte(testEncryptionKey))
	if err != nil || string(plainRefresh) != "refresh-new" {
		t.Fatalf("stored refresh=(%q,%v)", plainRefresh, err)
	}
}

func TestRepositoryCandidatesReturnsReauthorizationRequiredWhenRefreshRejected(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/login/oauth/access_token":
			_, _ = w.Write([]byte(`{"error":"bad_refresh_token","error_description":"The refresh token is invalid."}`))
		case "/user/repos":
			w.WriteHeader(http.StatusUnauthorized)
			_, _ = w.Write([]byte(`{"message":"Bad credentials"}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	app, store := configuredApp(t, "http://gitlab.test")
	ctx := configuredProviderWithOAuth(t, app, store, "github", server.URL, server.URL, server.Client())
	expires := time.Now().Add(time.Hour)
	store.credentials["user-1|github"] = storedCredential{
		providerUserID: "provider-user",
		account:        "linked-user",
		access:         encryptTestToken(t, "access-old"),
		refresh:        encryptTestToken(t, "refresh-old"),
		expiresAt:      &expires,
	}

	_, err := app.ListProviderRepositoryCandidates(ctx, "github")
	if !errors.Is(err, auth.ErrReauthorizationRequired) {
		t.Fatalf("error=%v, want ErrReauthorizationRequired", err)
	}
}

func TestRegisterProviderRepositoriesIsIdempotentAndSupportsMultiplePurposes(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/user/repos" {
			http.NotFound(w, r)
			return
		}
		if r.URL.Query().Get("page") == "1" {
			_, _ = w.Write([]byte(`[{"id":21,"full_name":"team/portal","name":"portal","html_url":"https://github.test/team/portal","clone_url":"https://github.test/team/portal.git","default_branch":"main","description":"Portal"}]`))
			return
		}
		_, _ = w.Write([]byte(`[]`))
	}))
	defer server.Close()

	app, store := configuredApp(t, "http://gitlab.test")
	ctx := configuredProvider(t, app, store, "github", server.URL, server.Client())
	selection := []RepositorySelection{{ProjectPath: "team/portal", Purposes: []string{"business", "issue", "issue"}}}

	first, err := app.RegisterProviderRepositories(ctx, "github", selection)
	if err != nil {
		t.Fatal(err)
	}
	if first.Created != 1 || first.Updated != 0 || len(first.Items) != 1 {
		t.Fatalf("first batch=%+v", first)
	}
	if first.Items[0].Kind != "business" || len(first.Items[0].Purposes) != 2 || first.Items[0].Purposes[0] != "issue" || first.Items[0].Purposes[1] != "business" {
		t.Fatalf("saved repository=%+v", first.Items[0])
	}
	second, err := app.RegisterProviderRepositories(ctx, "github", []RepositorySelection{{ProjectPath: "team/portal", Purposes: []string{"issue"}}})
	if err != nil {
		t.Fatal(err)
	}
	if second.Created != 0 || second.Updated != 1 || second.Items[0].Kind != "issue" {
		t.Fatalf("second batch=%+v", second)
	}
	if len(store.repositories) != 1 {
		t.Fatalf("repositories=%d", len(store.repositories))
	}
}

func TestRegisterProviderRepositoriesRejectsInvalidPurposesBeforeProviderAccess(t *testing.T) {
	app, _ := configuredApp(t, "http://gitlab.test")
	_, err := app.RegisterProviderRepositories(context.Background(), "github", []RepositorySelection{{ProjectPath: "team/portal", Purposes: []string{"unknown"}}})
	if !errors.Is(err, ErrInvalid) {
		t.Fatalf("error=%v", err)
	}
}

func TestRepositoryIssueAndPullRequestScanningMarksImportedIssues(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/repos/team/tracker/issues":
			if r.URL.Query().Get("state") != "open" || r.URL.Query().Get("page") != "1" || r.URL.Query().Get("per_page") != "20" {
				t.Errorf("issue query=%s", r.URL.RawQuery)
			}
			_, _ = w.Write([]byte(`[{"number":5,"title":"Already imported","state":"open","html_url":"https://github.test/team/tracker/issues/5","updated_at":"2026-12-11T08:00:00Z","user":{"login":"alice"}},{"number":6,"title":"New issue","state":"open","html_url":"https://github.test/team/tracker/issues/6","updated_at":"2026-12-11T09:00:00Z","user":{"login":"bob"}}]`))
		case "/repos/team/tracker/pulls":
			_, _ = w.Write([]byte(`[{"number":12,"title":"Open pull","state":"open","html_url":"https://github.test/team/tracker/pull/12","updated_at":"2026-12-11T10:00:00Z","user":{"login":"carol"}}]`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	app, store := configuredApp(t, "http://gitlab.test")
	ctx := configuredProvider(t, app, store, "github", server.URL, server.Client())
	store.repositories = append(store.repositories, model.Repository{ID: "repo-tracker", OwnerID: "user-1", Provider: "github", ProviderProjectID: "101", ProjectPath: "team/tracker", Kind: "issue", Purposes: []string{"issue"}, Name: "tracker"})
	store.plans["plan-5"] = model.IssuePlan{ID: "plan-5", OwnerID: "user-1", Provider: "github", ProviderProjectID: "101", ProjectPath: "team/tracker", IssueIID: 5}

	issues, err := app.ListRepositoryIssues(ctx, "repo-tracker", 1, 20)
	if err != nil {
		t.Fatal(err)
	}
	if len(issues.Items) != 2 || !issues.Items[0].Imported || issues.Items[1].Imported {
		t.Fatalf("issue page=%+v", issues)
	}
	if issues.Items[1].Author != "bob" || issues.Items[1].UpdatedAt.IsZero() {
		t.Fatalf("issue metadata=%+v", issues.Items[1])
	}

	pulls, err := app.ListRepositoryPullRequests(ctx, "repo-tracker", 1, 20)
	if err != nil {
		t.Fatal(err)
	}
	if len(pulls.Items) != 1 || pulls.Items[0].Number != 12 || pulls.Items[0].Author != "carol" {
		t.Fatalf("pull page=%+v", pulls)
	}
}

func TestImportRepositoryIssuesIsBatchedAndIdempotent(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/repos/team/tracker/issues/6":
			_, _ = w.Write([]byte(`{"number":6,"title":"Issue six","body":"Six","state":"open","html_url":"https://github.test/team/tracker/issues/6"}`))
		case "/repos/team/tracker/issues/7":
			_, _ = w.Write([]byte(`{"number":7,"title":"Issue seven","body":"Seven","state":"open","html_url":"https://github.test/team/tracker/issues/7"}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	app, store := configuredApp(t, "http://gitlab.test")
	ctx := configuredProvider(t, app, store, "github", server.URL, server.Client())
	store.repositories = append(store.repositories, model.Repository{ID: "repo-tracker", OwnerID: "user-1", Provider: "github", ProviderProjectID: "101", ProjectPath: "team/tracker", Kind: "issue", Purposes: []string{"issue"}, Name: "tracker"})

	first, err := app.ImportRepositoryIssues(ctx, "repo-tracker", []int{6, 7, 6})
	if err != nil {
		t.Fatal(err)
	}
	if first.Created != 2 || first.Updated != 0 || len(first.Items) != 2 {
		t.Fatalf("first import=%+v", first)
	}
	second, err := app.ImportRepositoryIssues(ctx, "repo-tracker", []int{6, 7})
	if err != nil {
		t.Fatal(err)
	}
	if second.Created != 0 || second.Updated != 2 || len(second.Items) != 2 {
		t.Fatalf("second import=%+v", second)
	}
	if len(store.plans) != 2 {
		t.Fatalf("plans=%d", len(store.plans))
	}
}

func TestRepositoryIssueOperationsRequireIssuePurposeAndValidPagination(t *testing.T) {
	app, store := configuredApp(t, "http://gitlab.test")
	ctx := auth.WithUserID(context.Background(), "user-1")
	store.repositories = append(store.repositories, model.Repository{ID: "repo-business", OwnerID: "user-1", Provider: "github", ProviderProjectID: "101", ProjectPath: "team/app", Kind: "business", Purposes: []string{"business"}, Name: "app"})

	if _, err := app.ListRepositoryIssues(ctx, "repo-business", 1, 20); !errors.Is(err, ErrNotFound) {
		t.Fatalf("business repository issue error=%v", err)
	}
	if _, err := app.ListRepositoryIssues(ctx, "repo-business", 0, 20); !errors.Is(err, ErrInvalid) {
		t.Fatalf("invalid page error=%v", err)
	}
	if _, err := app.ImportRepositoryIssues(ctx, "repo-business", []int{}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("empty import error=%v", err)
	}
}

func TestRefreshIssueSourceStatesUpdatesOnlySourceMetadata(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/repos/team/tracker/issues/5" {
			http.NotFound(w, r)
			return
		}
		_, _ = w.Write([]byte(`{"number":5,"title":"Tracker issue","body":"Body","state":"closed","state_reason":"completed","html_url":"https://github.test/team/tracker/issues/5","updated_at":"2026-12-11T10:00:00Z"}`))
	}))
	defer server.Close()

	app, store := configuredApp(t, "http://gitlab.test")
	ctx := configuredProvider(t, app, store, "github", server.URL, server.Client())
	stale := time.Now().Add(-time.Hour)
	store.plans["plan-state"] = model.IssuePlan{ID: "plan-state", OwnerID: "user-1", Provider: "github", ProjectPath: "team/tracker", ProviderProjectID: "101", IssueIID: 5, GitLabState: "open", Status: "DRAFT", SourceSyncedAt: &stale}

	result, err := app.RefreshIssueSourceStates(ctx, 20)
	if err != nil {
		t.Fatal(err)
	}
	if result.Checked != 1 || result.Updated != 1 || result.Failed != 0 {
		t.Fatalf("sync result=%+v", result)
	}
	plan := store.plans["plan-state"]
	if plan.GitLabState != "closed" || plan.StateReason != "completed" || plan.Status != "DRAFT" {
		t.Fatalf("plan source/status=%+v", plan)
	}
	if plan.SourceUpdatedAt == nil || !plan.SourceUpdatedAt.Equal(time.Date(2026, 12, 11, 10, 0, 0, 0, time.UTC)) {
		t.Fatalf("source updated at=%v", plan.SourceUpdatedAt)
	}
	if plan.SourceSyncedAt == nil || plan.SourceSyncedAt.Before(stale) {
		t.Fatalf("source synced at=%v", plan.SourceSyncedAt)
	}

	again, err := app.RefreshIssueSourceStates(ctx, 20)
	if err != nil {
		t.Fatal(err)
	}
	if again.Checked != 0 {
		t.Fatalf("fresh second sync=%+v", again)
	}
}

func TestSyncStaleIssueSourceStatesKeepsPlanOnProviderFailure(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		http.Error(w, "temporary outage", http.StatusBadGateway)
	}))
	defer server.Close()

	app, store := configuredApp(t, "http://gitlab.test")
	_ = configuredProvider(t, app, store, "github", server.URL, server.Client())
	stale := time.Now().Add(-time.Hour)
	store.plans["plan-failure"] = model.IssuePlan{ID: "plan-failure", OwnerID: "user-1", Provider: "github", ProjectPath: "team/tracker", ProviderProjectID: "101", IssueIID: 5, GitLabState: "open", Status: "PENDING_APPROVAL", SourceSyncedAt: &stale}

	result, err := app.SyncStaleIssueSourceStates(context.Background(), 20)
	if err != nil {
		t.Fatal(err)
	}
	if result.Checked != 1 || result.Updated != 0 || result.Failed != 1 {
		t.Fatalf("sync result=%+v", result)
	}
	plan := store.plans["plan-failure"]
	if plan.GitLabState != "open" || plan.Status != "PENDING_APPROVAL" {
		t.Fatalf("failed sync changed plan=%+v", plan)
	}
}

func TestGetRepositoryIssuePullAndSourceDetail(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/repos/team/web/issues/17":
			_, _ = w.Write([]byte(`{"number":17,"title":"Fix checkout flow","body":"## Steps\n- reproduce","state":"open","html_url":"https://github.test/team/web/issues/17","labels":[{"name":"bug"}],"user":{"login":"alice"},"created_at":"2026-12-10T08:00:00Z","updated_at":"2026-12-11T08:00:00Z"}`))
		case "/repos/team/web/issues/17/comments":
			_, _ = w.Write([]byte(`[{"id":1,"body":"Investigating now","user":{"login":"bob"},"created_at":"2026-12-11T08:30:00Z","updated_at":"2026-12-11T08:30:00Z"}]`))
		case "/repos/team/web/pulls/21":
			_, _ = w.Write([]byte(`{"number":21,"title":"Add detail drawer","body":"Implements drawer","state":"open","draft":false,"html_url":"https://github.test/team/web/pull/21","labels":[{"name":"ui"}],"head":{"ref":"feat/drawer"},"base":{"ref":"main"},"user":{"login":"carol"},"created_at":"2026-12-11T08:00:00Z","updated_at":"2026-12-11T09:00:00Z"}`))
		case "/repos/team/web/issues/21/comments":
			_, _ = w.Write([]byte(`[{"id":2,"body":"LGTM","user":{"login":"alice"},"created_at":"2026-12-11T09:30:00Z"}]`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	app, store := configuredApp(t, "http://gitlab.test")
	ctx := configuredProvider(t, app, store, "github", server.URL, server.Client())
	store.repositories = append(store.repositories, model.Repository{ID: "repo-web", OwnerID: "user-1", Provider: "github", ProviderProjectID: "101", ProjectPath: "team/web", Kind: "business", Purposes: []string{"issue", "business"}, Name: "web"})
	store.plans["plan-17"] = model.IssuePlan{ID: "plan-17", OwnerID: "user-1", Provider: "github", ProjectPath: "team/web", ProviderProjectID: "101", IssueIID: 17, Title: "Fix checkout flow", Description: "Cached body", GitLabState: "open", WebURL: "https://github.test/team/web/issues/17", Status: "DRAFT"}

	issueDetail, err := app.GetRepositoryIssueDetail(ctx, "repo-web", 17)
	if err != nil {
		t.Fatal(err)
	}
	if !issueDetail.Imported || issueDetail.IssuePlanID != "plan-17" || len(issueDetail.Labels) != 1 || len(issueDetail.Comments) != 1 {
		t.Fatalf("issueDetail=%+v", issueDetail)
	}

	prDetail, err := app.GetRepositoryPullRequestDetail(ctx, "repo-web", 21)
	if err != nil {
		t.Fatal(err)
	}
	if prDetail.SourceBranch != "feat/drawer" || prDetail.TargetBranch != "main" || len(prDetail.Comments) != 1 {
		t.Fatalf("prDetail=%+v", prDetail)
	}

	sourceDetail, err := app.GetIssueSourceDetail(ctx, "plan-17")
	if err != nil {
		t.Fatal(err)
	}
	if sourceDetail.LiveSyncFailed || sourceDetail.Body != "## Steps\n- reproduce" || len(sourceDetail.Comments) != 1 {
		t.Fatalf("sourceDetail=%+v", sourceDetail)
	}

	store.plans["plan-offline"] = model.IssuePlan{ID: "plan-offline", OwnerID: "user-1", Provider: "github", ProjectPath: "team/web", ProviderProjectID: "101", IssueIID: 99, Title: "Offline issue", Description: "Local snapshot", GitLabState: "open", WebURL: "https://github.test/team/web/issues/99", Status: "DRAFT"}
	fallback, err := app.GetIssueSourceDetail(ctx, "plan-offline")
	if err != nil {
		t.Fatal(err)
	}
	if !fallback.LiveSyncFailed || fallback.Body != "Local snapshot" {
		t.Fatalf("fallback=%+v", fallback)
	}
}

func TestIssueLabelsReadAndReplaceExistingRepositoryLabels(t *testing.T) {
	updateCalls := 0
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch {
		case r.Method == http.MethodGet && r.URL.Path == "/repos/team/tracker/labels":
			_, _ = w.Write([]byte(`[{"name":"bug","color":"#ff0000","description":"Defect"},{"name":"frontend","color":"#00ff00","description":"Frontend"}]`))
		case r.Method == http.MethodGet && r.URL.Path == "/repos/team/tracker/issues/5":
			_, _ = w.Write([]byte(`{"number":5,"title":"Tracker issue","state":"open","html_url":"https://github.test/team/tracker/issues/5","labels":[{"name":"bug"}]}`))
		case r.Method == http.MethodPut && r.URL.Path == "/repos/team/tracker/issues/5/labels":
			updateCalls++
			_, _ = w.Write([]byte(`[{"name":"frontend"}]`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	app, store := configuredApp(t, "http://gitlab.test")
	ctx := configuredProvider(t, app, store, "github", server.URL, server.Client())
	store.plans["plan-labels"] = model.IssuePlan{ID: "plan-labels", OwnerID: "user-1", Provider: "github", ProjectPath: "team/tracker", ProviderProjectID: "101", IssueIID: 5, Title: "Tracker issue", GitLabState: "open", Labels: []string{"bug"}, Status: "DRAFT"}

	catalog, err := app.GetIssueLabels(ctx, "plan-labels")
	if err != nil {
		t.Fatal(err)
	}
	if len(catalog.Selected) != 1 || catalog.Selected[0] != "bug" || len(catalog.Available) != 2 {
		t.Fatalf("catalog=%+v", catalog)
	}

	updated, err := app.UpdateIssueLabels(ctx, "plan-labels", []string{"frontend"})
	if err != nil {
		t.Fatal(err)
	}
	if len(updated.Labels) != 1 || updated.Labels[0] != "frontend" || updateCalls != 1 {
		t.Fatalf("updated plan=%+v calls=%d", updated, updateCalls)
	}
	if _, err := app.UpdateIssueLabels(ctx, "plan-labels", []string{"missing"}); !errors.Is(err, ErrInvalid) {
		t.Fatalf("invalid label error=%v", err)
	}
	if updateCalls != 1 {
		t.Fatalf("invalid label wrote to provider, calls=%d", updateCalls)
	}
}
