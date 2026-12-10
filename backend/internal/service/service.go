package service

import (
	"context"
	"errors"
	"net/url"
	"strings"

	"codedispatch-preview/internal/config"
	"codedispatch-preview/internal/model"
	"codedispatch-preview/internal/repository"

	"github.com/google/uuid"
)

var ErrGitLabUnavailable = errors.New("gitlab unavailable")
var ErrGitLabNotFound = errors.New("gitlab resource not found")
var ErrInvalid = errors.New("invalid input")
var ErrNotFound = repository.ErrNotFound
var ErrConflict = repository.ErrConflict

type Store interface {
	ListRepositories(context.Context) ([]model.Repository, error)
	CreateRepository(context.Context, model.Repository) (model.Repository, error)
	ListIssuePlans(context.Context, string, int, int) ([]model.IssuePlan, error)
	GetIssuePlan(context.Context, string) (model.IssuePlan, error)
	ImportIssue(context.Context, model.IssuePlan) (model.IssuePlan, bool, error)
	InboxSummary(context.Context) (model.InboxSummary, error)
	RunsSummary(context.Context, int) (model.RunsSummary, error)
}

type App struct {
	store  Store
	gitlab *GitLabClient
	cfg    *config.Config
}

func New(store Store, gitlab *GitLabClient, cfg *config.Config) *App {
	return &App{store: store, gitlab: gitlab, cfg: cfg}
}

func (a *App) ListRepositories(ctx context.Context) ([]model.Repository, error) {
	return a.store.ListRepositories(ctx)
}
func (a *App) ListIssuePlans(ctx context.Context, status string, limit, offset int) ([]model.IssuePlan, error) {
	if status != "" && !validPlanStatus(status) {
		return nil, ErrInvalid
	}
	if limit < 1 || limit > 100 || offset < 0 {
		return nil, ErrInvalid
	}
	return a.store.ListIssuePlans(ctx, status, limit, offset)
}
func (a *App) GetIssuePlan(ctx context.Context, id string) (model.IssuePlan, error) {
	if strings.TrimSpace(id) == "" {
		return model.IssuePlan{}, ErrInvalid
	}
	return a.store.GetIssuePlan(ctx, id)
}
func (a *App) InboxSummary(ctx context.Context) (model.InboxSummary, error) {
	return a.store.InboxSummary(ctx)
}
func (a *App) RunsSummary(ctx context.Context) (model.RunsSummary, error) {
	return a.store.RunsSummary(ctx, a.cfg.Policy.MaxConcurrentRuns)
}

func (a *App) Settings() model.Settings {
	gitlabConfigured := validBaseURL(a.cfg.GitLab.BaseURL) && strings.TrimSpace(a.cfg.GitLab.AdminToken) != ""
	llmConfigured := validBaseURL(a.cfg.LLM.BaseURL) && strings.TrimSpace(a.cfg.LLM.APIKey) != "" && strings.TrimSpace(a.cfg.LLM.DefaultModel) != ""
	settings := model.Settings{
		GitLab: model.GitLabSettings{Configured: gitlabConfigured},
		LLM:    model.LLMSettings{Configured: llmConfigured},
		Policy: model.PolicySettings{MaxConcurrentRuns: a.cfg.Policy.MaxConcurrentRuns, RunTimeoutSeconds: a.cfg.Policy.RunTimeoutSeconds, AutoRetryCount: a.cfg.Policy.AutoRetryCount},
	}
	if gitlabConfigured {
		settings.GitLab.BaseURL = strings.TrimRight(a.cfg.GitLab.BaseURL, "/")
	}
	if validBaseURL(a.cfg.LLM.BaseURL) {
		settings.LLM.BaseURL = strings.TrimRight(a.cfg.LLM.BaseURL, "/")
	}
	if strings.TrimSpace(a.cfg.LLM.DefaultModel) != "" {
		settings.LLM.DefaultModel = a.cfg.LLM.DefaultModel
	}
	return settings
}

func (a *App) RegisterRepository(ctx context.Context, kind, projectPath, description string, techStack []string, agentImage string) (model.Repository, error) {
	kind = strings.TrimSpace(kind)
	projectPath = strings.Trim(strings.TrimSpace(projectPath), "/")
	parsed, err := url.Parse("https://gitlab.invalid/" + projectPath)
	if err != nil || projectPath == "" || strings.Contains(projectPath, "..") || strings.Contains(projectPath, "?") || strings.Contains(projectPath, "#") || parsed.Path == "/" || (kind != "issue" && kind != "business") {
		return model.Repository{}, ErrInvalid
	}
	if kind == "issue" && (strings.TrimSpace(description) != "" || len(techStack) != 0 || strings.TrimSpace(agentImage) != "") { // issue repos do not use agent metadata
		return model.Repository{}, ErrInvalid
	}
	if a.gitlab == nil || strings.TrimSpace(a.cfg.GitLab.AdminToken) == "" {
		return model.Repository{}, ErrGitLabUnavailable
	}
	project, err := a.gitlab.GetProject(ctx, projectPath)
	if err != nil {
		if errors.Is(err, ErrGitLabNotFound) {
			return model.Repository{}, ErrNotFound
		}
		return model.Repository{}, err
	}
	canonicalPath := strings.Trim(project.Path, "/")
	if canonicalPath == "" {
		canonicalPath = projectPath
	}
	if strings.Trim(project.WebURL, " ") == "" || project.ID <= 0 {
		return model.Repository{}, ErrGitLabUnavailable
	}
	cloneURL := project.HTTPURLToRepo
	if cloneURL == "" {
		cloneURL = project.SSHURLToRepo
	}
	if techStack == nil {
		techStack = []string{}
	}
	return a.store.CreateRepository(ctx, model.Repository{
		ID: uuid.NewString(), Kind: kind, ProjectPath: canonicalPath, GitLabProjectID: project.ID,
		Name: project.Name, WebURL: project.WebURL, CloneURL: cloneURL, DefaultBranch: project.DefaultBranch,
		Description: strings.TrimSpace(description), TechStack: techStack, AgentImage: strings.TrimSpace(agentImage),
	})
}

func (a *App) ImportIssue(ctx context.Context, projectPath string, iid int) (model.IssuePlan, bool, error) {
	projectPath = strings.Trim(strings.TrimSpace(projectPath), "/")
	if projectPath == "" || iid <= 0 {
		return model.IssuePlan{}, false, ErrInvalid
	}
	if a.gitlab == nil || strings.TrimSpace(a.cfg.GitLab.AdminToken) == "" {
		return model.IssuePlan{}, false, ErrGitLabUnavailable
	}
	repos, err := a.store.ListRepositories(ctx)
	if err != nil {
		return model.IssuePlan{}, false, err
	}
	var issueRepo *model.Repository
	for i := range repos {
		if repos[i].Kind == "issue" && repos[i].ProjectPath == projectPath {
			issueRepo = &repos[i]
			break
		}
	}
	if issueRepo == nil {
		return model.IssuePlan{}, false, ErrNotFound
	}
	issue, err := a.gitlab.GetIssue(ctx, int(issueRepo.GitLabProjectID), iid)
	if err != nil {
		if errors.Is(err, ErrGitLabNotFound) {
			return model.IssuePlan{}, false, ErrNotFound
		}
		return model.IssuePlan{}, false, err
	}
	return a.store.ImportIssue(ctx, model.IssuePlan{
		ID: uuid.NewString(), ProjectPath: issueRepo.ProjectPath, IssueIID: issue.IID,
		Title: issue.Title, Description: issue.Description, GitLabState: issue.State,
		WebURL: issue.WebURL, Status: "DRAFT",
	})
}

func validPlanStatus(status string) bool {
	switch status {
	case "DRAFT", "PENDING_APPROVAL", "RUNNING", "PARTIAL_MERGED", "COMPLETED", "CANCELLED":
		return true
	default:
		return false
	}
}

func validBaseURL(value string) bool {
	parsed, err := url.Parse(strings.TrimSpace(value))
	return err == nil && (parsed.Scheme == "http" || parsed.Scheme == "https") && parsed.Host != ""
}
