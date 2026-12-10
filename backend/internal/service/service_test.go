package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strconv"
	"strings"
	"testing"

	"codedispatch-preview/internal/auth"
	"codedispatch-preview/internal/config"
	"codedispatch-preview/internal/model"
	"codedispatch-preview/internal/repository"
)

type memoryStore struct {
	repositories []model.Repository
	plans        map[string]model.IssuePlan
}

func (s *memoryStore) ListRepositories(context.Context, string) ([]model.Repository, error) {
	return append([]model.Repository{}, s.repositories...), nil
}
func (s *memoryStore) CreateRepository(_ context.Context, item model.Repository) (model.Repository, error) {
	for _, existing := range s.repositories {
		if existing.ProjectPath == item.ProjectPath {
			return model.Repository{}, repository.ErrConflict
		}
	}
	s.repositories = append(s.repositories, item)
	return item, nil
}
func (s *memoryStore) ListIssuePlans(context.Context, string, string, int, int) ([]model.IssuePlan, error) {
	return []model.IssuePlan{}, nil
}
func (s *memoryStore) GetIssuePlan(_ context.Context, _ string, id string) (model.IssuePlan, error) {
	item, ok := s.plans[id]
	if !ok {
		return model.IssuePlan{}, repository.ErrNotFound
	}
	return item, nil
}
func (s *memoryStore) ImportIssue(_ context.Context, item model.IssuePlan) (model.IssuePlan, bool, error) {
	key := fmt.Sprintf("%s#%d", item.ProjectPath, item.IssueIID)
	if prior, ok := s.plans[key]; ok {
		return prior, false, nil
	}
	s.plans[key] = item
	return item, true, nil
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
func (s *memoryStore) ListCredentials(context.Context, string) ([]auth.Credential, error) {
	return []auth.Credential{}, nil
}
func (s *memoryStore) GetCredential(context.Context, string, string) ([]byte, error) {
	return nil, auth.ErrNotConfigured
}
func (s *memoryStore) DeleteRepository(context.Context, string, string) error   { return nil }
func (s *memoryStore) DisconnectProvider(context.Context, string, string) error { return nil }
func (s *memoryStore) InboxSummary(context.Context, string) (model.InboxSummary, error) {
	return model.InboxSummary{}, nil
}
func (s *memoryStore) RunsSummary(_ context.Context, _ string, cap int) (model.RunsSummary, error) {
	return model.RunsSummary{ConcurrencyCap: cap, ActiveRuns: []model.ActiveRun{}}, nil
}

func configuredApp(t *testing.T, baseURL string) (*App, *memoryStore) {
	t.Helper()
	store := &memoryStore{plans: map[string]model.IssuePlan{}}
	cfg := &config.Config{
		GitLab: config.GitLabConfig{BaseURL: baseURL, AdminToken: "admin-secret", OAuthClientID: "client-id", OAuthClientSecret: "client-secret"},
		LLM:    config.LLMConfig{BaseURL: "https://llm.internal", APIKey: "llm-secret", DefaultModel: "split-model"},
		Policy: config.PolicyConfig{MaxConcurrentRuns: 4, RunTimeoutSeconds: 900, AutoRetryCount: 2},
	}
	return New(store, NewGitLabClient(baseURL, cfg.GitLab.AdminToken), cfg), store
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

func TestRegisterRepositoryValidatesGitLabProjectAndPersistsMetadata(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		_, _ = w.Write([]byte(`{"id":12,"path_with_namespace":"group/web","name":"Web","web_url":"https://gitlab/group/web","http_url_to_repo":"https://gitlab/group/web.git","default_branch":"main"}`))
	}))
	defer server.Close()
	app, store := configuredApp(t, server.URL)

	repo, err := app.RegisterRepository(context.Background(), "business", "group/web", "Portal", []string{"React"}, "node:22")
	if err != nil {
		t.Fatalf("RegisterRepository() error = %v", err)
	}
	if repo.ProviderProjectID != "12" || repo.Provider != "gitlab" || repo.DefaultBranch != "main" || len(store.repositories) != 1 {
		t.Fatalf("repository metadata was not persisted: %+v", repo)
	}
}

func TestRegisterRepositoryRejectsBadInputBeforeCallingGitLab(t *testing.T) {
	app, _ := configuredApp(t, "http://127.0.0.1:1")
	for _, test := range []struct{ kind, path string }{{"other", "group/repo"}, {"business", "../private"}, {"issue", "group/repo?private=true"}} {
		_, err := app.RegisterRepository(context.Background(), test.kind, test.path, "", nil, "")
		if !errors.Is(err, ErrInvalid) {
			t.Errorf("RegisterRepository(%q, %q) error = %v", test.kind, test.path, err)
		}
	}
}

func TestImportIssueRequiresRegisteredIssueRepositoryAndIsIdempotent(t *testing.T) {
	var calls int
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		if r.URL.Path != "/api/v4/projects/12/issues/101" {
			t.Errorf("unexpected path: %s", r.URL.Path)
		}
		_, _ = w.Write([]byte(`{"iid":101,"title":"Improve inbox","description":"Details","state":"opened","web_url":"https://gitlab/group/issues/-/issues/101"}`))
	}))
	defer server.Close()
	app, store := configuredApp(t, server.URL)
	store.repositories = append(store.repositories, model.Repository{Kind: "issue", Provider: "gitlab", ProjectPath: "group/issues", ProviderProjectID: strconv.FormatInt(12, 10)})

	first, created, err := app.ImportIssue(context.Background(), "group/issues", 101)
	if err != nil || !created {
		t.Fatalf("first ImportIssue() = (%v, %v), want created", first, created)
	}
	second, created, err := app.ImportIssue(context.Background(), "group/issues", 101)
	if err != nil || created || second.Title != first.Title {
		t.Fatalf("second ImportIssue() = (%v, %v), want existing", second, created)
	}
	if calls != 2 {
		t.Fatalf("GitLab fetch count = %d, want 2", calls)
	}
	if len(store.plans) != 1 {
		t.Fatalf("stored plans = %d, want 1", len(store.plans))
	}

	_, _, err = app.ImportIssue(context.Background(), "group/business", 101)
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
