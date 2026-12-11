package service

import (
	"context"
	"errors"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"

	"codedispatch-preview/internal/auth"
	"codedispatch-preview/internal/config"
	"codedispatch-preview/internal/model"
	"codedispatch-preview/internal/provider"
	"codedispatch-preview/internal/repository"

	"github.com/google/uuid"
)

var ErrGitLabUnavailable = errors.New("gitlab unavailable")
var ErrGitLabNotFound = errors.New("gitlab resource not found")
var ErrInvalid = errors.New("invalid input")
var ErrNotFound = repository.ErrNotFound
var ErrConflict = repository.ErrConflict

const issueSourceStaleAfter = 10 * time.Minute

type Store interface {
	ListRepositories(context.Context, string) ([]model.Repository, error)
	CreateRepository(context.Context, model.Repository) (model.Repository, error)
	UpsertRepositories(context.Context, string, []model.Repository) ([]model.RepositoryUpsertResult, error)
	ListIssuePlans(context.Context, string, string, int, int) ([]model.IssuePlan, error)
	ListIssuePlansByProvider(context.Context, string, string, string, int, int) ([]model.IssuePlan, error)
	GetIssuePlan(context.Context, string, string) (model.IssuePlan, error)
	ImportIssue(context.Context, model.IssuePlan) (model.IssuePlan, bool, error)
	ImportedIssueNumbers(context.Context, string, string, string) ([]int, error)
	UpdateIssueSource(context.Context, string, string, string, string, []string, time.Time, time.Time) (model.IssuePlan, error)
	ListIssuePlansForSourceSync(context.Context, string, time.Time, int) ([]model.IssuePlan, error)
	SaveWorkflowLayout(context.Context, string, string, int, []model.Subtask) (model.IssuePlan, error)
	InboxSummary(context.Context, string) (model.InboxSummary, error)
	RunsSummary(context.Context, string, int) (model.RunsSummary, error)
	ListCredentials(context.Context, string) ([]auth.Credential, error)
	GetCredential(context.Context, string, string) (auth.StoredCredential, error)
}

type RepositorySelection struct {
	ProjectPath string
	Purposes    []string
}

type App struct {
	store     Store
	gitlab    *GitLabClient
	providers map[string]provider.Client
	auth      *auth.Service
	cfg       *config.Config
	llmClient *http.Client
}

func New(store Store, gitlab *GitLabClient, cfg *config.Config) *App {
	clients := []provider.Client{provider.NewGitLab(cfg.GitLab, cfg.GitLab.OAuthClientID, cfg.GitLab.OAuthClientSecret), provider.NewGitHub(cfg.GitHub), provider.NewGitee(cfg.Gitee)}
	byName := map[string]provider.Client{}
	for _, client := range clients {
		byName[client.Name()] = client
	}
	app := &App{store: store, gitlab: gitlab, providers: byName, cfg: cfg}
	if authStore, ok := store.(auth.Store); ok {
		if key, err := auth.EncryptionKey(cfg.Auth.EncryptionKey); err == nil {
			app.auth, _ = auth.New(authStore, clients, key, cfg.Auth.CookieSecure)
		}
	}
	return app
}

func (a *App) Auth() *auth.Service { return a.auth }

func (a *App) ProviderClients() []provider.Client {
	return []provider.Client{a.providers["gitlab"], a.providers["github"], a.providers["gitee"]}
}

func (a *App) RegisterProviderRepository(ctx context.Context, providerName, kind, projectPath, description string, techStack []string, agentImage string, requestedPurposes ...string) (model.Repository, error) {
	providerName = strings.TrimSpace(providerName)
	kind = strings.TrimSpace(kind)
	projectPath = strings.Trim(strings.TrimSpace(projectPath), "/")
	if !validProvider(providerName) || !validProjectPath(projectPath) || (kind != "issue" && kind != "business") {
		return model.Repository{}, ErrInvalid
	}
	client := a.providers[providerName]
	if client == nil || !client.Configured() {
		return model.Repository{}, auth.ErrNotConfigured
	}
	var project provider.Project
	err := a.withProviderToken(ctx, providerName, func(token provider.Token) error {
		var callErr error
		project, callErr = client.GetProject(ctx, token, projectPath)
		return callErr
	})
	if errors.Is(err, provider.ErrNotFound) {
		return model.Repository{}, ErrNotFound
	}
	if err != nil {
		return model.Repository{}, err
	}
	purposes, err := normalizeRepositoryPurposes(requestedPurposes, kind)
	if err != nil {
		return model.Repository{}, err
	}
	if techStack == nil {
		techStack = []string{}
	}
	return a.store.CreateRepository(ctx, model.Repository{ID: uuid.NewString(), OwnerID: auth.UserID(ctx), Kind: primaryRepositoryKind(purposes), Purposes: purposes, Provider: providerName, ProjectPath: project.Path, ProviderProjectID: project.ID, Name: project.Name, WebURL: project.WebURL, CloneURL: project.CloneURL, DefaultBranch: project.DefaultBranch, Description: strings.TrimSpace(description), TechStack: techStack, AgentImage: strings.TrimSpace(agentImage)})
}

func (a *App) ListProviderRepositoryCandidates(ctx context.Context, providerName string) ([]model.RepositoryCandidate, error) {
	projects, err := a.listProviderProjects(ctx, providerName)
	if err != nil {
		return nil, err
	}
	repos, err := a.store.ListRepositories(ctx, auth.UserID(ctx))
	if err != nil {
		return nil, err
	}
	registeredByID := make(map[string]model.Repository, len(repos))
	registeredByPath := make(map[string]model.Repository, len(repos))
	for _, repo := range repos {
		if repo.Provider != strings.TrimSpace(providerName) {
			continue
		}
		registeredByID[repo.ProviderProjectID] = repo
		registeredByPath[repo.ProjectPath] = repo
	}
	candidates := make([]model.RepositoryCandidate, 0, len(projects))
	for _, project := range projects {
		repo, registered := registeredByID[project.ID]
		if !registered {
			repo, registered = registeredByPath[project.Path]
		}
		purposes := []string{"issue", "business"}
		if registered {
			purposes = repo.Purposes
			if len(purposes) == 0 && (repo.Kind == "issue" || repo.Kind == "business") {
				purposes = []string{repo.Kind}
			}
		}
		candidates = append(candidates, model.RepositoryCandidate{
			Provider:          strings.TrimSpace(providerName),
			ProviderProjectID: project.ID,
			ProjectPath:       project.Path,
			Name:              project.Name,
			WebURL:            project.WebURL,
			CloneURL:          project.CloneURL,
			DefaultBranch:     project.DefaultBranch,
			Description:       project.Description,
			Registered:        registered,
			Purposes:          purposes,
		})
	}
	sort.Slice(candidates, func(i, j int) bool {
		if candidates[i].Name == candidates[j].Name {
			return candidates[i].ProjectPath < candidates[j].ProjectPath
		}
		return candidates[i].Name < candidates[j].Name
	})
	return candidates, nil
}

func (a *App) GetRepository(ctx context.Context, repositoryID string) (model.Repository, error) {
	return a.ownedRepository(ctx, repositoryID)
}

func (a *App) ListRepositoryIssues(ctx context.Context, repositoryID string, page, perPage int) (model.RepositoryIssuePage, error) {
	if !validPageRequest(page, perPage) {
		return model.RepositoryIssuePage{}, ErrInvalid
	}
	repo, err := a.ownedRepository(ctx, repositoryID)
	if err != nil {
		return model.RepositoryIssuePage{}, err
	}
	if !repositoryHasPurpose(repo, "issue") {
		return model.RepositoryIssuePage{}, ErrNotFound
	}
	client, err := a.providerClient(repo.Provider)
	if err != nil {
		return model.RepositoryIssuePage{}, err
	}
	importedNumbers, err := a.store.ImportedIssueNumbers(ctx, auth.UserID(ctx), repo.Provider, repo.ProjectPath)
	if err != nil {
		return model.RepositoryIssuePage{}, err
	}
	imported := make(map[int]struct{}, len(importedNumbers))
	for _, number := range importedNumbers {
		imported[number] = struct{}{}
	}
	var issues []provider.Issue
	var hasMore bool
	err = a.withProviderToken(ctx, repo.Provider, func(token provider.Token) error {
		var callErr error
		issues, hasMore, callErr = client.ListIssues(ctx, token, repo.ProjectPath, page, perPage)
		return callErr
	})
	if errors.Is(err, provider.ErrNotFound) {
		return model.RepositoryIssuePage{}, ErrNotFound
	}
	if err != nil {
		return model.RepositoryIssuePage{}, err
	}
	items := make([]model.RepositoryIssueCandidate, 0, len(issues))
	for _, issue := range issues {
		_, alreadyImported := imported[issue.Number]
		items = append(items, model.RepositoryIssueCandidate{Number: issue.Number, Title: issue.Title, State: issue.State, Author: issue.Author, Labels: nonNilStrings(issue.Labels), WebURL: issue.WebURL, UpdatedAt: issue.UpdatedAt, Imported: alreadyImported})
	}
	return model.RepositoryIssuePage{Items: items, Page: page, PerPage: perPage, HasMore: hasMore}, nil
}

func (a *App) ListRepositoryPullRequests(ctx context.Context, repositoryID string, page, perPage int) (model.RepositoryPullRequestPage, error) {
	if !validPageRequest(page, perPage) {
		return model.RepositoryPullRequestPage{}, ErrInvalid
	}
	repo, err := a.ownedRepository(ctx, repositoryID)
	if err != nil {
		return model.RepositoryPullRequestPage{}, err
	}
	client, err := a.providerClient(repo.Provider)
	if err != nil {
		return model.RepositoryPullRequestPage{}, err
	}
	var pullRequests []provider.PullRequest
	var hasMore bool
	err = a.withProviderToken(ctx, repo.Provider, func(token provider.Token) error {
		var callErr error
		pullRequests, hasMore, callErr = client.ListPullRequests(ctx, token, repo.ProjectPath, page, perPage)
		return callErr
	})
	if errors.Is(err, provider.ErrNotFound) {
		return model.RepositoryPullRequestPage{}, ErrNotFound
	}
	if err != nil {
		return model.RepositoryPullRequestPage{}, err
	}
	items := make([]model.RepositoryPullRequest, 0, len(pullRequests))
	for _, pullRequest := range pullRequests {
		items = append(items, model.RepositoryPullRequest{Number: pullRequest.Number, Title: pullRequest.Title, State: pullRequest.State, Author: pullRequest.Author, WebURL: pullRequest.WebURL, UpdatedAt: pullRequest.UpdatedAt})
	}
	return model.RepositoryPullRequestPage{Items: items, Page: page, PerPage: perPage, HasMore: hasMore}, nil
}

func (a *App) GetRepositoryIssueDetail(ctx context.Context, repositoryID string, number int) (model.RepositoryIssueDetail, error) {
	if number < 1 {
		return model.RepositoryIssueDetail{}, ErrInvalid
	}
	repo, err := a.ownedRepository(ctx, repositoryID)
	if err != nil {
		return model.RepositoryIssueDetail{}, err
	}
	if !repositoryHasPurpose(repo, "issue") {
		return model.RepositoryIssueDetail{}, ErrNotFound
	}
	client, err := a.providerClient(repo.Provider)
	if err != nil {
		return model.RepositoryIssueDetail{}, err
	}
	var issue provider.Issue
	var comments []provider.Comment
	err = a.withProviderToken(ctx, repo.Provider, func(token provider.Token) error {
		var callErr error
		issue, callErr = client.GetIssue(ctx, token, repo.ProjectPath, number)
		if callErr != nil {
			return callErr
		}
		comments, callErr = client.ListIssueComments(ctx, token, repo.ProjectPath, number)
		return callErr
	})
	if errors.Is(err, provider.ErrNotFound) {
		return model.RepositoryIssueDetail{}, ErrNotFound
	}
	if err != nil {
		return model.RepositoryIssueDetail{}, err
	}
	imported, issuePlanID, err := a.findImportedIssuePlan(ctx, repo.Provider, repo.ProjectPath, number)
	if err != nil {
		return model.RepositoryIssueDetail{}, err
	}
	return model.RepositoryIssueDetail{
		Number:      issue.Number,
		Title:       issue.Title,
		Body:        issue.Body,
		State:       issue.State,
		Author:      issue.Author,
		Labels:      nonNilStrings(issue.Labels),
		WebURL:      issue.WebURL,
		CreatedAt:   issue.CreatedAt,
		UpdatedAt:   issue.UpdatedAt,
		Imported:    imported,
		IssuePlanID: issuePlanID,
		Comments:    mapProviderComments(comments),
	}, nil
}

func (a *App) GetRepositoryPullRequestDetail(ctx context.Context, repositoryID string, number int) (model.RepositoryPullRequestDetail, error) {
	if number < 1 {
		return model.RepositoryPullRequestDetail{}, ErrInvalid
	}
	repo, err := a.ownedRepository(ctx, repositoryID)
	if err != nil {
		return model.RepositoryPullRequestDetail{}, err
	}
	client, err := a.providerClient(repo.Provider)
	if err != nil {
		return model.RepositoryPullRequestDetail{}, err
	}
	var pr provider.PullRequest
	var comments []provider.Comment
	err = a.withProviderToken(ctx, repo.Provider, func(token provider.Token) error {
		var callErr error
		pr, callErr = client.GetPullRequest(ctx, token, repo.ProjectPath, number)
		if callErr != nil {
			return callErr
		}
		comments, callErr = client.ListPullRequestComments(ctx, token, repo.ProjectPath, number)
		return callErr
	})
	if errors.Is(err, provider.ErrNotFound) {
		return model.RepositoryPullRequestDetail{}, ErrNotFound
	}
	if err != nil {
		return model.RepositoryPullRequestDetail{}, err
	}
	return model.RepositoryPullRequestDetail{
		Number:       pr.Number,
		Title:        pr.Title,
		Body:         pr.Body,
		State:        pr.State,
		Author:       pr.Author,
		Labels:       nonNilStrings(pr.Labels),
		SourceBranch: pr.SourceBranch,
		TargetBranch: pr.TargetBranch,
		Draft:        pr.Draft,
		WebURL:       pr.WebURL,
		CreatedAt:    pr.CreatedAt,
		UpdatedAt:    pr.UpdatedAt,
		Comments:     mapProviderComments(comments),
	}, nil
}

func (a *App) GetIssueSourceDetail(ctx context.Context, issuePlanID string) (model.RepositoryIssueDetail, error) {
	plan, err := a.GetIssuePlan(ctx, issuePlanID)
	if err != nil {
		return model.RepositoryIssueDetail{}, err
	}
	detail := model.RepositoryIssueDetail{
		Number:      plan.IssueIID,
		Title:       plan.Title,
		Body:        plan.Description,
		State:       plan.GitLabState,
		Labels:      nonNilStrings(plan.Labels),
		WebURL:      plan.WebURL,
		CreatedAt:   plan.CreatedAt,
		UpdatedAt:   plan.UpdatedAt,
		Imported:    true,
		IssuePlanID: plan.ID,
		Comments:    []model.RepositoryComment{},
	}
	client, err := a.providerClient(plan.Provider)
	if err != nil {
		detail.LiveSyncFailed = true
		return detail, nil
	}
	var issue provider.Issue
	var comments []provider.Comment
	err = a.withProviderToken(ctx, plan.Provider, func(token provider.Token) error {
		var callErr error
		issue, callErr = client.GetIssue(ctx, token, plan.ProjectPath, plan.IssueIID)
		if callErr != nil {
			return callErr
		}
		comments, callErr = client.ListIssueComments(ctx, token, plan.ProjectPath, plan.IssueIID)
		return callErr
	})
	if err != nil {
		detail.LiveSyncFailed = true
		return detail, nil
	}
	detail.Title = issue.Title
	detail.Body = issue.Body
	detail.State = issue.State
	detail.Author = issue.Author
	detail.Labels = nonNilStrings(issue.Labels)
	if issue.WebURL != "" {
		detail.WebURL = issue.WebURL
	}
	if !issue.CreatedAt.IsZero() {
		detail.CreatedAt = issue.CreatedAt
	}
	if !issue.UpdatedAt.IsZero() {
		detail.UpdatedAt = issue.UpdatedAt
	}
	detail.Comments = mapProviderComments(comments)
	return detail, nil
}

func (a *App) findImportedIssuePlan(ctx context.Context, providerName, projectPath string, number int) (bool, string, error) {
	plans, err := a.store.ListIssuePlansByProvider(ctx, auth.UserID(ctx), providerName, "", 100, 0)
	if err != nil {
		return false, "", err
	}
	for _, plan := range plans {
		if plan.ProjectPath == projectPath && plan.IssueIID == number {
			return true, plan.ID, nil
		}
	}
	numbers, err := a.store.ImportedIssueNumbers(ctx, auth.UserID(ctx), providerName, projectPath)
	if err != nil {
		return false, "", err
	}
	for _, item := range numbers {
		if item == number {
			return true, "", nil
		}
	}
	return false, "", nil
}

func mapProviderComments(comments []provider.Comment) []model.RepositoryComment {
	items := make([]model.RepositoryComment, 0, len(comments))
	for _, comment := range comments {
		items = append(items, model.RepositoryComment{
			ID:        comment.ID,
			Author:    comment.Author,
			Body:      comment.Body,
			CreatedAt: comment.CreatedAt,
			UpdatedAt: comment.UpdatedAt,
		})
	}
	return items
}

func nonNilStrings(values []string) []string {
	if len(values) == 0 {
		return []string{}
	}
	return values
}

func (a *App) ImportRepositoryIssues(ctx context.Context, repositoryID string, issueNumbers []int) (model.IssueBatchResult, error) {
	numbers, err := normalizeIssueNumbers(issueNumbers)
	if err != nil {
		return model.IssueBatchResult{}, err
	}
	repo, err := a.ownedRepository(ctx, repositoryID)
	if err != nil {
		return model.IssueBatchResult{}, err
	}
	if !repositoryHasPurpose(repo, "issue") {
		return model.IssueBatchResult{}, ErrNotFound
	}
	client, err := a.providerClient(repo.Provider)
	if err != nil {
		return model.IssueBatchResult{}, err
	}
	issues := make([]provider.Issue, 0, len(numbers))
	err = a.withProviderToken(ctx, repo.Provider, func(token provider.Token) error {
		for _, number := range numbers {
			issue, callErr := client.GetIssue(ctx, token, repo.ProjectPath, number)
			if callErr != nil {
				return callErr
			}
			issues = append(issues, issue)
		}
		return nil
	})
	if errors.Is(err, provider.ErrNotFound) {
		return model.IssueBatchResult{}, ErrNotFound
	}
	if err != nil {
		return model.IssueBatchResult{}, err
	}
	result := model.IssueBatchResult{Items: make([]model.IssuePlan, 0, len(issues))}
	for index, issue := range issues {
		number := issue.Number
		if number < 1 {
			number = numbers[index]
		}
		item, created, importErr := a.store.ImportIssue(ctx, model.IssuePlan{ID: uuid.NewString(), OwnerID: auth.UserID(ctx), Provider: repo.Provider, ProjectPath: repo.ProjectPath, ProviderProjectID: repo.ProviderProjectID, IssueIID: number, Title: issue.Title, Description: issue.Body, GitLabState: issue.State, Labels: nonNilStrings(issue.Labels), StateReason: issue.StateReason, SourceUpdatedAt: sourceUpdatedAt(issue), SourceSyncedAt: sourceSyncedNow(), WebURL: issue.WebURL, Status: "DRAFT"})
		if importErr != nil {
			return model.IssueBatchResult{}, importErr
		}
		result.Items = append(result.Items, item)
		if created {
			result.Created++
		} else {
			result.Updated++
		}
	}
	return result, nil
}

func (a *App) ownedRepository(ctx context.Context, repositoryID string) (model.Repository, error) {
	repositoryID = strings.TrimSpace(repositoryID)
	if repositoryID == "" {
		return model.Repository{}, ErrInvalid
	}
	repos, err := a.store.ListRepositories(ctx, auth.UserID(ctx))
	if err != nil {
		return model.Repository{}, err
	}
	for _, repo := range repos {
		if repo.ID == repositoryID {
			return repo, nil
		}
	}
	return model.Repository{}, ErrNotFound
}

func (a *App) providerClient(providerName string) (provider.Client, error) {
	client := a.providers[providerName]
	if client == nil || !client.Configured() {
		return nil, auth.ErrNotConfigured
	}
	return client, nil
}

func repositoryHasPurpose(repo model.Repository, purpose string) bool {
	for _, value := range repo.Purposes {
		if value == purpose {
			return true
		}
	}
	return repo.Kind == purpose
}

func normalizeIssueNumbers(values []int) ([]int, error) {
	if len(values) == 0 || len(values) > 100 {
		return nil, ErrInvalid
	}
	seen := make(map[int]struct{}, len(values))
	result := make([]int, 0, len(values))
	for _, number := range values {
		if number < 1 {
			return nil, ErrInvalid
		}
		if _, exists := seen[number]; exists {
			continue
		}
		seen[number] = struct{}{}
		result = append(result, number)
	}
	if len(result) == 0 {
		return nil, ErrInvalid
	}
	return result, nil
}

func validPageRequest(page, perPage int) bool {
	return page > 0 && perPage > 0 && perPage <= 100
}

func (a *App) RegisterProviderRepositories(ctx context.Context, providerName string, selections []RepositorySelection) (model.RepositoryBatchResult, error) {
	providerName = strings.TrimSpace(providerName)
	if !validProvider(providerName) || len(selections) == 0 {
		return model.RepositoryBatchResult{}, ErrInvalid
	}
	selected := make(map[string][]string, len(selections))
	for _, selection := range selections {
		projectPath := strings.Trim(strings.TrimSpace(selection.ProjectPath), "/")
		if !validProjectPath(projectPath) {
			return model.RepositoryBatchResult{}, ErrInvalid
		}
		purposes, err := normalizeRepositoryPurposes(selection.Purposes, "")
		if err != nil {
			return model.RepositoryBatchResult{}, err
		}
		selected[projectPath] = purposes
	}
	projects, err := a.listProviderProjects(ctx, providerName)
	if err != nil {
		return model.RepositoryBatchResult{}, err
	}
	projectsByPath := make(map[string]provider.Project, len(projects))
	for _, project := range projects {
		projectsByPath[project.Path] = project
	}
	repos := make([]model.Repository, 0, len(selected))
	for projectPath, purposes := range selected {
		project, ok := projectsByPath[projectPath]
		if !ok {
			return model.RepositoryBatchResult{}, ErrNotFound
		}
		repos = append(repos, model.Repository{
			ID:                uuid.NewString(),
			OwnerID:           auth.UserID(ctx),
			Kind:              primaryRepositoryKind(purposes),
			Purposes:          purposes,
			Provider:          providerName,
			ProjectPath:       project.Path,
			ProviderProjectID: project.ID,
			Name:              project.Name,
			WebURL:            project.WebURL,
			CloneURL:          project.CloneURL,
			DefaultBranch:     project.DefaultBranch,
			Description:       project.Description,
			TechStack:         []string{},
		})
	}
	sort.Slice(repos, func(i, j int) bool { return repos[i].ProjectPath < repos[j].ProjectPath })
	results, err := a.store.UpsertRepositories(ctx, auth.UserID(ctx), repos)
	if err != nil {
		return model.RepositoryBatchResult{}, err
	}
	batch := model.RepositoryBatchResult{Items: make([]model.Repository, 0, len(results))}
	for _, result := range results {
		batch.Items = append(batch.Items, result.Repository)
		if result.Created {
			batch.Created++
		} else {
			batch.Updated++
		}
	}
	return batch, nil
}

func (a *App) listProviderProjects(ctx context.Context, providerName string) ([]provider.Project, error) {
	providerName = strings.TrimSpace(providerName)
	if !validProvider(providerName) {
		return nil, ErrInvalid
	}
	client := a.providers[providerName]
	if client == nil || !client.Configured() {
		return nil, auth.ErrNotConfigured
	}
	var projects []provider.Project
	err := a.withProviderToken(ctx, providerName, func(token provider.Token) error {
		var callErr error
		projects, callErr = client.ListProjects(ctx, token)
		return callErr
	})
	if errors.Is(err, provider.ErrInvalid) {
		return nil, ErrInvalid
	}
	if errors.Is(err, provider.ErrNotFound) {
		return nil, ErrNotFound
	}
	if err != nil {
		return nil, err
	}
	return projects, nil
}

func normalizeRepositoryPurposes(requested []string, fallbackKind string) ([]string, error) {
	if len(requested) == 0 {
		if fallbackKind == "issue" || fallbackKind == "business" {
			return []string{fallbackKind}, nil
		}
		return nil, ErrInvalid
	}
	selected := make(map[string]struct{}, len(requested))
	for _, purpose := range requested {
		purpose = strings.TrimSpace(purpose)
		if purpose != "issue" && purpose != "business" {
			return nil, ErrInvalid
		}
		selected[purpose] = struct{}{}
	}
	purposes := make([]string, 0, 2)
	for _, purpose := range []string{"issue", "business"} {
		if _, ok := selected[purpose]; ok {
			purposes = append(purposes, purpose)
		}
	}
	return purposes, nil
}

func primaryRepositoryKind(purposes []string) string {
	for _, purpose := range purposes {
		if purpose == "business" {
			return "business"
		}
	}
	return "issue"
}

func (a *App) ImportProviderIssue(ctx context.Context, providerName, projectPath string, iid int) (model.IssuePlan, bool, error) {
	providerName = strings.TrimSpace(providerName)
	projectPath = strings.Trim(strings.TrimSpace(projectPath), "/")
	if !validProvider(providerName) || !validProjectPath(projectPath) || iid < 1 {
		return model.IssuePlan{}, false, ErrInvalid
	}
	repos, err := a.store.ListRepositories(ctx, auth.UserID(ctx))
	if err != nil {
		return model.IssuePlan{}, false, err
	}
	var issueRepo *model.Repository
	for i := range repos {
		if repos[i].Kind == "issue" && repos[i].Provider == providerName && repos[i].ProjectPath == projectPath {
			issueRepo = &repos[i]
			break
		}
	}
	if issueRepo == nil {
		return model.IssuePlan{}, false, ErrNotFound
	}
	client := a.providers[providerName]
	if client == nil || !client.Configured() {
		return model.IssuePlan{}, false, auth.ErrNotConfigured
	}
	var issue provider.Issue
	err = a.withProviderToken(ctx, providerName, func(token provider.Token) error {
		var callErr error
		issue, callErr = client.GetIssue(ctx, token, issueRepo.ProjectPath, iid)
		return callErr
	})
	if errors.Is(err, provider.ErrNotFound) {
		return model.IssuePlan{}, false, ErrNotFound
	}
	if err != nil {
		return model.IssuePlan{}, false, err
	}
	return a.store.ImportIssue(ctx, model.IssuePlan{ID: uuid.NewString(), OwnerID: auth.UserID(ctx), Provider: providerName, ProjectPath: issueRepo.ProjectPath, ProviderProjectID: issueRepo.ProviderProjectID, IssueIID: issue.Number, Title: issue.Title, Description: issue.Body, GitLabState: issue.State, Labels: nonNilStrings(issue.Labels), StateReason: issue.StateReason, SourceUpdatedAt: sourceUpdatedAt(issue), SourceSyncedAt: sourceSyncedNow(), WebURL: issue.WebURL, Status: "DRAFT"})
}

func (a *App) accessToken(ctx context.Context, providerName string) (provider.Token, error) {
	return a.accessTokenForUser(ctx, auth.UserID(ctx), providerName)
}

func (a *App) accessTokenForUser(ctx context.Context, userID, providerName string) (provider.Token, error) {
	if a.auth == nil {
		return provider.Token{}, auth.ErrNotConfigured
	}
	return a.auth.AccessToken(ctx, userID, providerName)
}

func (a *App) withProviderToken(ctx context.Context, providerName string, call func(provider.Token) error) error {
	return a.withProviderTokenForUser(ctx, auth.UserID(ctx), providerName, call)
}

func (a *App) withProviderTokenForUser(ctx context.Context, userID, providerName string, call func(provider.Token) error) error {
	token, err := a.accessTokenForUser(ctx, userID, providerName)
	if err != nil {
		return err
	}
	err = call(token)
	if !errors.Is(err, provider.ErrUnauthorized) && !errors.Is(err, provider.ErrForbidden) {
		return err
	}
	if a.auth == nil {
		return auth.ErrNotConfigured
	}
	token, err = a.auth.RefreshAccessToken(ctx, userID, providerName)
	if err != nil {
		return err
	}
	err = call(token)
	if errors.Is(err, provider.ErrUnauthorized) || errors.Is(err, provider.ErrForbidden) {
		return auth.ErrReauthorizationRequired
	}
	return err
}

func validProvider(value string) bool {
	return value == "gitlab" || value == "github" || value == "gitee"
}
func validProjectPath(value string) bool {
	if value == "" || strings.Contains(value, "..") || strings.ContainsAny(value, "?#\\ ") {
		return false
	}
	for _, part := range strings.Split(value, "/") {
		if part == "" || part == "." {
			return false
		}
	}
	return true
}

func (a *App) ListRepositories(ctx context.Context) ([]model.Repository, error) {
	return a.store.ListRepositories(ctx, auth.UserID(ctx))
}

func (a *App) DeleteRepository(ctx context.Context, userID, repoID string) error {
	if userID == "" || repoID == "" {
		return ErrInvalid
	}
	return a.repositoryDelete(ctx, userID, repoID)
}
func (a *App) repositoryDelete(ctx context.Context, userID, repoID string) error {
	store, ok := a.store.(interface {
		DeleteRepository(context.Context, string, string) error
	})
	if !ok {
		return errors.New("repository delete unavailable")
	}
	return store.DeleteRepository(ctx, userID, repoID)
}
func (a *App) ListIssuePlans(ctx context.Context, status string, limit, offset int) ([]model.IssuePlan, error) {
	if status != "" && !validPlanStatus(status) {
		return nil, ErrInvalid
	}
	if limit < 1 || limit > 100 || offset < 0 {
		return nil, ErrInvalid
	}
	return a.store.ListIssuePlans(ctx, auth.UserID(ctx), status, limit, offset)
}
func (a *App) ListIssuePlansByProvider(ctx context.Context, providerName, status string, limit, offset int) ([]model.IssuePlan, error) {
	if !validProvider(providerName) {
		return nil, ErrInvalid
	}
	if status != "" && !validPlanStatus(status) {
		return nil, ErrInvalid
	}
	if limit < 1 || limit > 100 || offset < 0 {
		return nil, ErrInvalid
	}
	return a.store.ListIssuePlansByProvider(ctx, auth.UserID(ctx), providerName, status, limit, offset)
}
func (a *App) GetIssuePlan(ctx context.Context, id string) (model.IssuePlan, error) {
	if strings.TrimSpace(id) == "" {
		return model.IssuePlan{}, ErrInvalid
	}
	return a.store.GetIssuePlan(ctx, auth.UserID(ctx), id)
}

func (a *App) RefreshIssueSourceStates(ctx context.Context, limit int) (model.IssueStateSyncResult, error) {
	if limit < 1 || limit > 200 {
		return model.IssueStateSyncResult{}, ErrInvalid
	}
	return a.syncIssueSourceStates(ctx, auth.UserID(ctx), limit)
}

func (a *App) SyncStaleIssueSourceStates(ctx context.Context, limit int) (model.IssueStateSyncResult, error) {
	if limit < 1 || limit > 500 {
		return model.IssueStateSyncResult{}, ErrInvalid
	}
	return a.syncIssueSourceStates(ctx, "", limit)
}

func (a *App) RefreshIssueSourceState(ctx context.Context, id string) (model.IssuePlan, error) {
	id = strings.TrimSpace(id)
	if id == "" {
		return model.IssuePlan{}, ErrInvalid
	}
	plan, err := a.store.GetIssuePlan(ctx, auth.UserID(ctx), id)
	if err != nil {
		return model.IssuePlan{}, err
	}
	updated, _, err := a.syncIssueSourceState(ctx, plan)
	return updated, err
}

func (a *App) GetIssueLabels(ctx context.Context, issueID string) (model.IssueLabelCatalog, error) {
	plan, err := a.GetIssuePlan(ctx, issueID)
	if err != nil {
		return model.IssueLabelCatalog{}, err
	}
	client, err := a.providerClient(plan.Provider)
	if err != nil {
		return model.IssueLabelCatalog{}, err
	}
	var available []provider.Label
	var issue provider.Issue
	err = a.withProviderToken(ctx, plan.Provider, func(token provider.Token) error {
		var callErr error
		available, callErr = client.ListLabels(ctx, token, plan.ProjectPath)
		if callErr != nil {
			return callErr
		}
		issue, callErr = client.GetIssue(ctx, token, plan.ProjectPath, plan.IssueIID)
		return callErr
	})
	if errors.Is(err, provider.ErrNotFound) {
		return model.IssueLabelCatalog{}, ErrNotFound
	}
	if err != nil {
		return model.IssueLabelCatalog{}, err
	}
	selected := nonNilStrings(issue.Labels)
	seen := make(map[string]struct{}, len(available))
	catalog := make([]model.IssueLabelInfo, 0, len(available)+len(selected))
	for _, label := range available {
		name := strings.TrimSpace(label.Name)
		if name == "" {
			continue
		}
		seen[name] = struct{}{}
		catalog = append(catalog, model.IssueLabelInfo{Name: name, Color: label.Color, Description: label.Description})
	}
	for _, name := range selected {
		if _, exists := seen[name]; exists {
			continue
		}
		catalog = append(catalog, model.IssueLabelInfo{Name: name})
	}
	return model.IssueLabelCatalog{Selected: selected, Available: catalog}, nil
}

func (a *App) UpdateIssueLabels(ctx context.Context, issueID string, labels []string) (model.IssuePlan, error) {
	selected, err := normalizeLabelSelection(labels)
	if err != nil {
		return model.IssuePlan{}, err
	}
	plan, err := a.GetIssuePlan(ctx, issueID)
	if err != nil {
		return model.IssuePlan{}, err
	}
	client, err := a.providerClient(plan.Provider)
	if err != nil {
		return model.IssuePlan{}, err
	}
	var updatedLabels []string
	err = a.withProviderToken(ctx, plan.Provider, func(token provider.Token) error {
		available, callErr := client.ListLabels(ctx, token, plan.ProjectPath)
		if callErr != nil {
			return callErr
		}
		availableNames := make(map[string]struct{}, len(available))
		for _, label := range available {
			availableNames[strings.TrimSpace(label.Name)] = struct{}{}
		}
		for _, label := range selected {
			if _, exists := availableNames[label]; !exists {
				return ErrInvalid
			}
		}
		updatedLabels, callErr = client.UpdateIssueLabels(ctx, token, plan.ProjectPath, plan.IssueIID, selected)
		return callErr
	})
	if errors.Is(err, provider.ErrNotFound) {
		return model.IssuePlan{}, ErrNotFound
	}
	if err != nil {
		return model.IssuePlan{}, err
	}
	updated, err := a.store.UpdateIssueSource(ctx, plan.OwnerID, plan.ID, plan.GitLabState, plan.StateReason, nonNilStrings(updatedLabels), timeValue(plan.SourceUpdatedAt), time.Now().UTC())
	return updated, err
}

func normalizeLabelSelection(labels []string) ([]string, error) {
	if len(labels) > 100 {
		return nil, ErrInvalid
	}
	seen := make(map[string]struct{}, len(labels))
	result := make([]string, 0, len(labels))
	for _, label := range labels {
		label = strings.TrimSpace(label)
		if label == "" {
			return nil, ErrInvalid
		}
		if _, exists := seen[label]; exists {
			return nil, ErrInvalid
		}
		seen[label] = struct{}{}
		result = append(result, label)
	}
	return result, nil
}

func (a *App) syncIssueSourceStates(ctx context.Context, ownerID string, limit int) (model.IssueStateSyncResult, error) {
	plans, err := a.store.ListIssuePlansForSourceSync(ctx, ownerID, time.Now().UTC().Add(-issueSourceStaleAfter), limit)
	if err != nil {
		return model.IssueStateSyncResult{}, err
	}
	result := model.IssueStateSyncResult{}
	for _, plan := range plans {
		result.Checked++
		_, changed, syncErr := a.syncIssueSourceState(ctx, plan)
		if syncErr != nil {
			result.Failed++
			continue
		}
		if changed {
			result.Updated++
		}
	}
	return result, nil
}

func (a *App) syncIssueSourceState(ctx context.Context, plan model.IssuePlan) (model.IssuePlan, bool, error) {
	if plan.OwnerID == "" || plan.ID == "" {
		return model.IssuePlan{}, false, ErrInvalid
	}
	client, err := a.providerClient(plan.Provider)
	if err != nil {
		return model.IssuePlan{}, false, err
	}
	var issue provider.Issue
	err = a.withProviderTokenForUser(ctx, plan.OwnerID, plan.Provider, func(token provider.Token) error {
		var callErr error
		issue, callErr = client.GetIssue(ctx, token, plan.ProjectPath, plan.IssueIID)
		return callErr
	})
	if errors.Is(err, provider.ErrNotFound) {
		return model.IssuePlan{}, false, ErrNotFound
	}
	if err != nil {
		return model.IssuePlan{}, false, err
	}
	sourceUpdated := sourceUpdatedAt(issue)
	if sourceUpdated == nil {
		sourceUpdated = plan.SourceUpdatedAt
	}
	changed := plan.GitLabState != issue.State || plan.StateReason != issue.StateReason || !sameStrings(plan.Labels, issue.Labels) || !sameTime(plan.SourceUpdatedAt, sourceUpdated)
	updated, err := a.store.UpdateIssueSource(ctx, plan.OwnerID, plan.ID, issue.State, issue.StateReason, nonNilStrings(issue.Labels), timeValue(sourceUpdated), time.Now().UTC())
	return updated, changed, err
}

func sourceUpdatedAt(issue provider.Issue) *time.Time {
	if issue.UpdatedAt.IsZero() {
		return nil
	}
	value := issue.UpdatedAt
	return &value
}

func sourceSyncedNow() *time.Time {
	value := time.Now().UTC()
	return &value
}

func timeValue(value *time.Time) time.Time {
	if value == nil {
		return time.Time{}
	}
	return *value
}

func sameTime(left, right *time.Time) bool {
	if left == nil || right == nil {
		return left == nil && right == nil
	}
	return left.Equal(*right)
}

func sameStrings(left, right []string) bool {
	if len(left) != len(right) {
		return false
	}
	for index := range left {
		if left[index] != right[index] {
			return false
		}
	}
	return true
}

func (a *App) SaveWorkflowLayout(ctx context.Context, id string, expectedRevision int, tasks []model.Subtask) (model.IssuePlan, error) {
	if strings.TrimSpace(id) == "" || expectedRevision < 0 || len(tasks) > 100 {
		return model.IssuePlan{}, ErrInvalid
	}
	seenIDs := make(map[string]struct{}, len(tasks))
	seenOrder := make(map[int]map[int]struct{})
	for i := range tasks {
		tasks[i].Title = strings.TrimSpace(tasks[i].Title)
		tasks[i].Prompt = strings.TrimSpace(tasks[i].Prompt)
		if tasks[i].Title == "" || tasks[i].ExecutionWave < 1 || tasks[i].ExecutionWave > 100 || tasks[i].SortOrder < 0 || tasks[i].SortOrder > 100 {
			return model.IssuePlan{}, ErrInvalid
		}
		if tasks[i].ID != "" {
			if _, exists := seenIDs[tasks[i].ID]; exists {
				return model.IssuePlan{}, ErrInvalid
			}
			seenIDs[tasks[i].ID] = struct{}{}
		}
		if seenOrder[tasks[i].ExecutionWave] == nil {
			seenOrder[tasks[i].ExecutionWave] = make(map[int]struct{})
		}
		if _, exists := seenOrder[tasks[i].ExecutionWave][tasks[i].SortOrder]; exists {
			return model.IssuePlan{}, ErrInvalid
		}
		seenOrder[tasks[i].ExecutionWave][tasks[i].SortOrder] = struct{}{}
	}
	for _, positions := range seenOrder {
		orders := make([]int, 0, len(positions))
		for order := range positions {
			orders = append(orders, order)
		}
		sort.Ints(orders)
		for index, order := range orders {
			if index != order {
				return model.IssuePlan{}, ErrInvalid
			}
		}
	}
	maxWave := 0
	for wave := range seenOrder {
		if wave > maxWave {
			maxWave = wave
		}
	}
	if maxWave != len(seenOrder) {
		return model.IssuePlan{}, ErrInvalid
	}
	plan, err := a.store.SaveWorkflowLayout(ctx, auth.UserID(ctx), id, expectedRevision, tasks)
	if errors.Is(err, repository.ErrInvalid) {
		return model.IssuePlan{}, ErrInvalid
	}
	return plan, err
}

func (a *App) InboxSummary(ctx context.Context) (model.InboxSummary, error) {
	return a.store.InboxSummary(ctx, auth.UserID(ctx))
}
func (a *App) RunsSummary(ctx context.Context) (model.RunsSummary, error) {
	return a.store.RunsSummary(ctx, auth.UserID(ctx), a.cfg.Policy.MaxConcurrentRuns)
}

func (a *App) Settings() model.Settings {
	llmConfigured := validBaseURL(a.cfg.LLM.BaseURL) && strings.TrimSpace(a.cfg.LLM.APIKey) != "" && strings.TrimSpace(a.cfg.LLM.DefaultModel) != ""
	gitlabConfigured := a.providers["gitlab"] != nil && a.providers["gitlab"].Configured()
	settings := model.Settings{
		Providers: []model.ProviderSettings{
			{Provider: "gitlab", Name: "GitLab", Configured: gitlabConfigured, BaseURL: safeBaseURL(a.cfg.GitLab.BaseURL)},
			{Provider: "github", Name: "GitHub", Configured: strings.TrimSpace(a.cfg.GitHub.ClientID) != "" && strings.TrimSpace(a.cfg.GitHub.ClientSecret) != "", BaseURL: a.cfg.GitHub.BaseURL},
			{Provider: "gitee", Name: "Gitee", Configured: strings.TrimSpace(a.cfg.Gitee.ClientID) != "" && strings.TrimSpace(a.cfg.Gitee.ClientSecret) != "", BaseURL: a.cfg.Gitee.BaseURL},
		},
		LLM:    model.LLMSettings{Configured: llmConfigured},
		Policy: model.PolicySettings{MaxConcurrentRuns: a.cfg.Policy.MaxConcurrentRuns, RunTimeoutSeconds: a.cfg.Policy.RunTimeoutSeconds, AutoRetryCount: a.cfg.Policy.AutoRetryCount},
	}
	settings.LLM.BaseURL = safeBaseURL(a.cfg.LLM.BaseURL)
	if strings.TrimSpace(a.cfg.LLM.DefaultModel) != "" {
		settings.LLM.DefaultModel = a.cfg.LLM.DefaultModel
	}
	return settings
}

func (a *App) SettingsForUser(ctx context.Context) (model.Settings, error) {
	settings := a.Settings()
	if auth.UserID(ctx) == "" {
		return settings, nil
	}
	linked, err := a.store.ListCredentials(ctx, auth.UserID(ctx))
	if err != nil {
		return settings, err
	}
	for _, credential := range linked {
		for i := range settings.Providers {
			if settings.Providers[i].Provider == credential.Provider {
				settings.Providers[i].Connected = true
				settings.Providers[i].Account = credential.Account
			}
		}
	}
	if llmCfg, err := a.GetLLMGatewayConfig(ctx); err == nil && llmCfg.Source == "user" {
		settings.LLM.Configured = llmCfg.Configured
		settings.LLM.BaseURL = llmCfg.BaseURL
		if llmCfg.CodingModel != "" {
			settings.LLM.DefaultModel = llmCfg.CodingModel
		} else if llmCfg.DefaultModel != "" {
			settings.LLM.DefaultModel = llmCfg.DefaultModel
		}
	}
	return settings, nil
}

func safeBaseURL(value string) string {
	parsed, err := url.Parse(strings.TrimSpace(value))
	if err != nil || (parsed.Scheme != "http" && parsed.Scheme != "https") || parsed.Host == "" || parsed.User != nil {
		return ""
	}
	return strings.TrimRight(parsed.String(), "/")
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
