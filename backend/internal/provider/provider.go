package provider

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"strings"
	"time"

	"codedispatch-preview/internal/config"
)

var ErrNotFound = errors.New("provider resource not found")
var ErrUnauthorized = errors.New("provider authorization rejected")
var ErrForbidden = errors.New("provider operation forbidden")
var ErrUnavailable = errors.New("provider unavailable")
var ErrInvalid = errors.New("unsupported provider")

type Identity struct{ ID, Username, Email string }
type Token struct {
	AccessToken, RefreshToken string
	ExpiresAt                 *time.Time
}
type Project struct{ ID, Path, Name, WebURL, CloneURL, DefaultBranch, Description string }
type Issue struct {
	Number                                          int
	Title, Body, State, StateReason, WebURL, Author string
	Labels                                          []string
	CreatedAt                                       time.Time
	UpdatedAt                                       time.Time
}
type PullRequest struct {
	Number                             int
	Title, Body, State, WebURL, Author string
	SourceBranch, TargetBranch         string
	Draft                              bool
	Labels                             []string
	CreatedAt                          time.Time
	UpdatedAt                          time.Time
}
type Comment struct {
	ID        string
	Author    string
	Body      string
	CreatedAt time.Time
	UpdatedAt time.Time
}
type Label struct {
	Name        string
	Color       string
	Description string
}

type Client interface {
	Name() string
	Configured() bool
	AuthorizationURL(state, redirectURI string) string
	ExchangeCode(context.Context, string, string) (Token, error)
	RefreshToken(context.Context, string) (Token, error)
	CurrentUser(context.Context, Token) (Identity, error)
	ListProjects(context.Context, Token) ([]Project, error)
	GetProject(context.Context, Token, string) (Project, error)
	GetIssue(context.Context, Token, string, int) (Issue, error)
	GetPullRequest(context.Context, Token, string, int) (PullRequest, error)
	ListIssues(context.Context, Token, string, int, int) ([]Issue, bool, error)
	ListPullRequests(context.Context, Token, string, int, int) ([]PullRequest, bool, error)
	ListIssueComments(context.Context, Token, string, int) ([]Comment, error)
	ListPullRequestComments(context.Context, Token, string, int) ([]Comment, error)
	ListLabels(context.Context, Token, string) ([]Label, error)
	UpdateIssueLabels(context.Context, Token, string, int, []string) ([]string, error)
}

type projectPayload struct {
	ID            json.RawMessage `json:"id"`
	Path          string          `json:"path_with_namespace"`
	FullName      string          `json:"full_name"`
	Name          string          `json:"name"`
	WebURL        string          `json:"web_url"`
	HTMLURL       string          `json:"html_url"`
	CloneURL      string          `json:"http_url_to_repo"`
	CloneHTTPS    string          `json:"clone_url"`
	DefaultBranch string          `json:"default_branch"`
	Description   string          `json:"description"`
}

type issuePayload struct {
	Number      int             `json:"number"`
	IID         int             `json:"iid"`
	Title       string          `json:"title"`
	Body        string          `json:"body"`
	Description string          `json:"description"`
	State       string          `json:"state"`
	StateReason string          `json:"state_reason"`
	WebURL      string          `json:"web_url"`
	HTMLURL     string          `json:"html_url"`
	Labels      json.RawMessage `json:"labels"`
	CreatedAt   time.Time       `json:"created_at"`
	UpdatedAt   time.Time       `json:"updated_at"`
	User        struct {
		Login string `json:"login"`
	} `json:"user"`
	Author struct {
		Username string `json:"username"`
	} `json:"author"`
	PullRequest json.RawMessage `json:"pull_request"`
}

type pullRequestPayload struct {
	Number         int             `json:"number"`
	IID            int             `json:"iid"`
	Title          string          `json:"title"`
	Body           string          `json:"body"`
	Description    string          `json:"description"`
	State          string          `json:"state"`
	WebURL         string          `json:"web_url"`
	HTMLURL        string          `json:"html_url"`
	Labels         json.RawMessage `json:"labels"`
	SourceBranch   string          `json:"source_branch"`
	TargetBranch   string          `json:"target_branch"`
	Draft          bool            `json:"draft"`
	WorkInProgress bool            `json:"work_in_progress"`
	CreatedAt      time.Time       `json:"created_at"`
	UpdatedAt      time.Time       `json:"updated_at"`
	Head           struct {
		Ref string `json:"ref"`
	} `json:"head"`
	Base struct {
		Ref string `json:"ref"`
	} `json:"base"`
	User struct {
		Login string `json:"login"`
	} `json:"user"`
	Author struct {
		Username string `json:"username"`
	} `json:"author"`
}

type labelPayload struct {
	Name        string `json:"name"`
	Color       string `json:"color"`
	Description string `json:"description"`
}

type commentPayload struct {
	ID        json.RawMessage `json:"id"`
	Body      string          `json:"body"`
	System    bool            `json:"system"`
	CreatedAt time.Time       `json:"created_at"`
	UpdatedAt time.Time       `json:"updated_at"`
	User      struct {
		Login string `json:"login"`
		Name  string `json:"name"`
	} `json:"user"`
	Author struct {
		Username string `json:"username"`
		Name     string `json:"name"`
	} `json:"author"`
}

type client struct {
	name, clientID, clientSecret, baseURL, oauthBase string
	http                                             *http.Client
}

func NewGitLab(cfg config.GitLabConfig, clientID, clientSecret string) Client {
	return &client{name: "gitlab", clientID: clientID, clientSecret: clientSecret, baseURL: strings.TrimRight(cfg.BaseURL, "/"), oauthBase: strings.TrimRight(cfg.BaseURL, "/"), http: &http.Client{Timeout: 12 * time.Second}}
}
func NewGitHub(cfg config.OAuthProviderConfig) Client {
	return &client{name: "github", clientID: cfg.ClientID, clientSecret: cfg.ClientSecret, baseURL: "https://api.github.com", oauthBase: "https://github.com", http: &http.Client{Timeout: 12 * time.Second}}
}
func NewGitee(cfg config.OAuthProviderConfig) Client {
	return &client{name: "gitee", clientID: cfg.ClientID, clientSecret: cfg.ClientSecret, baseURL: strings.TrimRight(cfg.BaseURL, "/"), oauthBase: "https://gitee.com", http: &http.Client{Timeout: 12 * time.Second}}
}

func NewTestClient(name, baseURL, oauthBase, clientID, clientSecret string, httpClient *http.Client) Client {
	return &client{name: name, baseURL: strings.TrimRight(baseURL, "/"), oauthBase: strings.TrimRight(oauthBase, "/"), clientID: clientID, clientSecret: clientSecret, http: httpClient}
}

func (c *client) Name() string { return c.name }
func (c *client) AuthorizationURL(state, redirectURI string) string {
	endpoint := c.oauthBase + "/oauth/authorize"
	if c.name == "github" {
		endpoint = c.oauthBase + "/login/oauth/authorize"
	}
	q := url.Values{"client_id": {c.clientID}, "redirect_uri": {redirectURI}, "state": {state}}
	if c.name == "gitlab" {
		q.Set("response_type", "code")
		q.Set("scope", "read_user api")
	} else if c.name == "github" {
		q.Set("scope", "repo read:user user:email")
	} else {
		q.Set("scope", "user_info projects issues pull_requests")
	}
	return endpoint + "?" + q.Encode()
}
func (c *client) ExchangeCode(ctx context.Context, code, redirectURI string) (Token, error) {
	endpoint := c.oauthBase + "/oauth/token"
	if c.name == "github" {
		endpoint = c.oauthBase + "/login/oauth/access_token"
	}
	values := url.Values{"client_id": {c.clientID}, "client_secret": {c.clientSecret}, "code": {code}, "redirect_uri": {redirectURI}, "grant_type": {"authorization_code"}}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(values.Encode()))
	if err != nil {
		return Token{}, ErrUnavailable
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")
	resp, err := c.http.Do(req)
	if err != nil {
		return Token{}, ErrUnavailable
	}
	defer resp.Body.Close()
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		return Token{}, ErrUnavailable
	}
	var payload struct {
		AccessToken  string `json:"access_token"`
		RefreshToken string `json:"refresh_token"`
		ExpiresIn    int    `json:"expires_in"`
		Error        string `json:"error"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil || payload.AccessToken == "" {
		return Token{}, ErrUnavailable
	}
	var expires *time.Time
	if payload.ExpiresIn > 0 {
		t := time.Now().Add(time.Duration(payload.ExpiresIn) * time.Second)
		expires = &t
	}
	return Token{AccessToken: payload.AccessToken, RefreshToken: payload.RefreshToken, ExpiresAt: expires}, nil
}

func (c *client) RefreshToken(ctx context.Context, refreshToken string) (Token, error) {
	if c.name != "github" || strings.TrimSpace(refreshToken) == "" {
		return Token{}, ErrInvalid
	}
	values := url.Values{
		"client_id":     {c.clientID},
		"client_secret": {c.clientSecret},
		"refresh_token": {refreshToken},
		"grant_type":    {"refresh_token"},
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, c.oauthBase+"/login/oauth/access_token", strings.NewReader(values.Encode()))
	if err != nil {
		return Token{}, ErrUnavailable
	}
	req.Header.Set("Content-Type", "application/x-www-form-urlencoded")
	req.Header.Set("Accept", "application/json")
	resp, err := c.http.Do(req)
	if err != nil {
		return Token{}, ErrUnavailable
	}
	defer resp.Body.Close()
	var payload struct {
		AccessToken      string `json:"access_token"`
		RefreshToken     string `json:"refresh_token"`
		ExpiresIn        int    `json:"expires_in"`
		Error            string `json:"error"`
		ErrorDescription string `json:"error_description"`
	}
	if err := json.NewDecoder(resp.Body).Decode(&payload); err != nil {
		return Token{}, ErrUnavailable
	}
	if resp.StatusCode == http.StatusBadRequest || resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden || payload.Error != "" {
		return Token{}, ErrUnauthorized
	}
	if resp.StatusCode < 200 || resp.StatusCode > 299 || payload.AccessToken == "" {
		return Token{}, ErrUnavailable
	}
	var expires *time.Time
	if payload.ExpiresIn > 0 {
		t := time.Now().Add(time.Duration(payload.ExpiresIn) * time.Second)
		expires = &t
	}
	return Token{AccessToken: payload.AccessToken, RefreshToken: payload.RefreshToken, ExpiresAt: expires}, nil
}

func (c *client) CurrentUser(ctx context.Context, token Token) (Identity, error) {
	path := "/user"
	if c.name == "gitlab" {
		path = "/api/v4/user"
	} else if c.name == "gitee" {
		path = "/user"
	}
	var raw struct {
		ID       json.RawMessage `json:"id"`
		Username string          `json:"username"`
		Login    string          `json:"login"`
		Name     string          `json:"name"`
		Email    string          `json:"email"`
	}
	if err := c.get(ctx, token, path, &raw); err != nil {
		return Identity{}, err
	}
	var id string
	if json.Unmarshal(raw.ID, &id) != nil {
		_ = json.Unmarshal(raw.ID, &id)
	}
	if id == "" {
		var n int64
		_ = json.Unmarshal(raw.ID, &n)
		id = fmt.Sprint(n)
	}
	username := raw.Username
	if username == "" {
		username = raw.Login
	}
	if username == "" {
		username = raw.Name
	}
	if id == "" || username == "" {
		return Identity{}, ErrUnavailable
	}
	return Identity{ID: id, Username: username, Email: raw.Email}, nil
}
func (c *client) ListProjects(ctx context.Context, token Token) ([]Project, error) {
	const pageSize = 100
	const maxPages = 100
	projects := make([]Project, 0)
	seen := make(map[string]struct{})
	for page := 1; page <= maxPages; page++ {
		var endpoint string
		switch c.name {
		case "gitlab":
			endpoint = fmt.Sprintf("/api/v4/projects?membership=true&min_access_level=20&simple=true&order_by=last_activity_at&sort=desc&per_page=%d&page=%d", pageSize, page)
		case "github":
			endpoint = fmt.Sprintf("/user/repos?affiliation=owner,collaborator,organization_member&sort=updated&per_page=%d&page=%d", pageSize, page)
		case "gitee":
			endpoint = fmt.Sprintf("/user/repos?type=all&sort=updated&direction=desc&per_page=%d&page=%d", pageSize, page)
		default:
			return nil, ErrInvalid
		}
		var raw []projectPayload
		if err := c.get(ctx, token, endpoint, &raw); err != nil {
			return nil, err
		}
		if len(raw) == 0 {
			return projects, nil
		}
		for _, item := range raw {
			project, err := normalizeProject(item)
			if err != nil {
				return nil, err
			}
			if _, exists := seen[project.ID]; exists {
				continue
			}
			seen[project.ID] = struct{}{}
			projects = append(projects, project)
		}
		if len(raw) < pageSize {
			return projects, nil
		}
	}
	return nil, ErrUnavailable
}

func (c *client) GetProject(ctx context.Context, token Token, path string) (Project, error) {
	if !validProjectPath(path) {
		return Project{}, ErrInvalid
	}
	endpoint := "/repos/" + escapePath(path)
	if c.name == "gitlab" {
		endpoint = "/api/v4/projects/" + url.PathEscape(path)
	} else if c.name == "gitee" {
		endpoint = "/repos/" + escapePath(path)
	}
	var raw projectPayload
	if err := c.get(ctx, token, endpoint, &raw); err != nil {
		return Project{}, err
	}
	return normalizeProject(raw)
}

func normalizeProject(raw projectPayload) (Project, error) {
	id := ""
	if json.Unmarshal(raw.ID, &id) != nil {
		var number int64
		_ = json.Unmarshal(raw.ID, &number)
		id = fmt.Sprint(number)
	}
	if raw.Path == "" {
		raw.Path = raw.FullName
	}
	if raw.WebURL == "" {
		raw.WebURL = raw.HTMLURL
	}
	if raw.CloneURL == "" {
		raw.CloneURL = raw.CloneHTTPS
	}
	if id == "" || raw.Path == "" || raw.WebURL == "" {
		return Project{}, ErrUnavailable
	}
	return Project{ID: id, Path: raw.Path, Name: raw.Name, WebURL: raw.WebURL, CloneURL: raw.CloneURL, DefaultBranch: raw.DefaultBranch, Description: raw.Description}, nil
}

func (c *client) GetIssue(ctx context.Context, token Token, path string, number int) (Issue, error) {
	if !validProjectPath(path) || number < 1 {
		return Issue{}, ErrInvalid
	}
	var raw issuePayload
	endpoint := fmt.Sprintf("/repos/%s/issues/%d", escapePath(path), number)
	if c.name == "gitlab" {
		endpoint = fmt.Sprintf("/api/v4/projects/%s/issues/%d", url.PathEscape(path), number)
	} else if c.name == "gitee" {
		endpoint = fmt.Sprintf("/repos/%s/issues/%d", escapePath(path), number)
	}
	if err := c.get(ctx, token, endpoint, &raw); err != nil {
		return Issue{}, err
	}
	return normalizeIssue(raw), nil
}

func (c *client) ListIssues(ctx context.Context, token Token, path string, page, perPage int) ([]Issue, bool, error) {
	if !validProjectPath(path) || !validPage(page, perPage) {
		return nil, false, ErrInvalid
	}
	var endpoint string
	switch c.name {
	case "gitlab":
		endpoint = fmt.Sprintf("/api/v4/projects/%s/issues?state=opened&order_by=updated_at&sort=desc&per_page=%d&page=%d", url.PathEscape(path), perPage, page)
	case "github":
		endpoint = fmt.Sprintf("/repos/%s/issues?state=open&sort=updated&direction=desc&per_page=%d&page=%d", escapePath(path), perPage, page)
	case "gitee":
		endpoint = fmt.Sprintf("/repos/%s/issues?state=open&sort=updated&direction=desc&per_page=%d&page=%d", escapePath(path), perPage, page)
	default:
		return nil, false, ErrInvalid
	}
	var raw []issuePayload
	if err := c.get(ctx, token, endpoint, &raw); err != nil {
		return nil, false, err
	}
	items := make([]Issue, 0, len(raw))
	for _, item := range raw {
		// GitHub's Issues API also returns Pull Requests; only Issue records belong here.
		if c.name == "github" && len(item.PullRequest) > 0 && string(item.PullRequest) != "null" {
			continue
		}
		items = append(items, normalizeIssue(item))
	}
	return items, len(raw) == perPage, nil
}

func (c *client) ListPullRequests(ctx context.Context, token Token, path string, page, perPage int) ([]PullRequest, bool, error) {
	if !validProjectPath(path) || !validPage(page, perPage) {
		return nil, false, ErrInvalid
	}
	var endpoint string
	switch c.name {
	case "gitlab":
		endpoint = fmt.Sprintf("/api/v4/projects/%s/merge_requests?state=opened&order_by=updated_at&sort=desc&per_page=%d&page=%d", url.PathEscape(path), perPage, page)
	case "github":
		endpoint = fmt.Sprintf("/repos/%s/pulls?state=open&sort=updated&direction=desc&per_page=%d&page=%d", escapePath(path), perPage, page)
	case "gitee":
		endpoint = fmt.Sprintf("/repos/%s/pulls?state=open&sort=updated&direction=desc&per_page=%d&page=%d", escapePath(path), perPage, page)
	default:
		return nil, false, ErrInvalid
	}
	var raw []pullRequestPayload
	if err := c.get(ctx, token, endpoint, &raw); err != nil {
		return nil, false, err
	}
	items := make([]PullRequest, 0, len(raw))
	for _, item := range raw {
		items = append(items, normalizePullRequest(item))
	}
	return items, len(raw) == perPage, nil
}

func (c *client) GetPullRequest(ctx context.Context, token Token, path string, number int) (PullRequest, error) {
	if !validProjectPath(path) || number < 1 {
		return PullRequest{}, ErrInvalid
	}
	var endpoint string
	switch c.name {
	case "gitlab":
		endpoint = fmt.Sprintf("/api/v4/projects/%s/merge_requests/%d", url.PathEscape(path), number)
	case "github", "gitee":
		endpoint = fmt.Sprintf("/repos/%s/pulls/%d", escapePath(path), number)
	default:
		return PullRequest{}, ErrInvalid
	}
	var raw pullRequestPayload
	if err := c.get(ctx, token, endpoint, &raw); err != nil {
		return PullRequest{}, err
	}
	return normalizePullRequest(raw), nil
}

func (c *client) ListIssueComments(ctx context.Context, token Token, path string, number int) ([]Comment, error) {
	if !validProjectPath(path) || number < 1 {
		return nil, ErrInvalid
	}
	var endpoint string
	switch c.name {
	case "gitlab":
		endpoint = fmt.Sprintf("/api/v4/projects/%s/issues/%d/notes?per_page=100&sort=asc", url.PathEscape(path), number)
	case "github", "gitee":
		endpoint = fmt.Sprintf("/repos/%s/issues/%d/comments?per_page=100", escapePath(path), number)
	default:
		return nil, ErrInvalid
	}
	return c.fetchComments(ctx, token, endpoint)
}

func (c *client) ListPullRequestComments(ctx context.Context, token Token, path string, number int) ([]Comment, error) {
	if !validProjectPath(path) || number < 1 {
		return nil, ErrInvalid
	}
	var endpoint string
	switch c.name {
	case "gitlab":
		endpoint = fmt.Sprintf("/api/v4/projects/%s/merge_requests/%d/notes?per_page=100&sort=asc", url.PathEscape(path), number)
	case "github":
		endpoint = fmt.Sprintf("/repos/%s/issues/%d/comments?per_page=100", escapePath(path), number)
	case "gitee":
		endpoint = fmt.Sprintf("/repos/%s/pulls/%d/comments?per_page=100", escapePath(path), number)
	default:
		return nil, ErrInvalid
	}
	return c.fetchComments(ctx, token, endpoint)
}

func (c *client) fetchComments(ctx context.Context, token Token, endpoint string) ([]Comment, error) {
	var raw []commentPayload
	if err := c.get(ctx, token, endpoint, &raw); err != nil {
		return nil, err
	}
	items := make([]Comment, 0, len(raw))
	for _, item := range raw {
		if item.System {
			continue
		}
		items = append(items, normalizeComment(item))
	}
	return items, nil
}

func (c *client) ListLabels(ctx context.Context, token Token, path string) ([]Label, error) {
	if !validProjectPath(path) {
		return nil, ErrInvalid
	}
	const pageSize = 100
	labels := make([]Label, 0)
	seen := make(map[string]struct{})
	for page := 1; page <= 100; page++ {
		var endpoint string
		switch c.name {
		case "gitlab":
			endpoint = fmt.Sprintf("/api/v4/projects/%s/labels?per_page=%d&page=%d", url.PathEscape(path), pageSize, page)
		case "github", "gitee":
			endpoint = fmt.Sprintf("/repos/%s/labels?per_page=%d&page=%d", escapePath(path), pageSize, page)
		default:
			return nil, ErrInvalid
		}
		var raw []labelPayload
		if err := c.get(ctx, token, endpoint, &raw); err != nil {
			return nil, err
		}
		for _, item := range raw {
			name := strings.TrimSpace(item.Name)
			if name == "" {
				continue
			}
			if _, exists := seen[name]; exists {
				continue
			}
			seen[name] = struct{}{}
			labels = append(labels, Label{Name: name, Color: strings.TrimSpace(item.Color), Description: strings.TrimSpace(item.Description)})
		}
		if len(raw) < pageSize {
			return labels, nil
		}
	}
	return labels, nil
}

func (c *client) UpdateIssueLabels(ctx context.Context, token Token, path string, number int, labels []string) ([]string, error) {
	if !validProjectPath(path) || number < 1 || !validLabelNames(labels) {
		return nil, ErrInvalid
	}
	switch c.name {
	case "github":
		var raw []labelPayload
		if err := c.request(ctx, token, http.MethodPut, fmt.Sprintf("/repos/%s/issues/%d/labels", escapePath(path), number), map[string]any{"labels": labels}, &raw); err != nil {
			return nil, err
		}
		return labelNames(raw), nil
	case "gitlab":
		var raw issuePayload
		if err := c.request(ctx, token, http.MethodPut, fmt.Sprintf("/api/v4/projects/%s/issues/%d", url.PathEscape(path), number), map[string]any{"labels": strings.Join(labels, ",")}, &raw); err != nil {
			return nil, err
		}
		return parseLabels(raw.Labels), nil
	case "gitee":
		var raw issuePayload
		if err := c.request(ctx, token, http.MethodPatch, fmt.Sprintf("/repos/%s/issues/%d", escapePath(path), number), map[string]any{"labels": strings.Join(labels, ",")}, &raw); err != nil {
			return nil, err
		}
		return parseLabels(raw.Labels), nil
	default:
		return nil, ErrInvalid
	}
}

func labelNames(items []labelPayload) []string {
	names := make([]string, 0, len(items))
	for _, item := range items {
		if name := strings.TrimSpace(item.Name); name != "" {
			names = append(names, name)
		}
	}
	return names
}

func validLabelNames(labels []string) bool {
	if len(labels) > 100 {
		return false
	}
	seen := make(map[string]struct{}, len(labels))
	for _, label := range labels {
		label = strings.TrimSpace(label)
		if label == "" {
			return false
		}
		if _, exists := seen[label]; exists {
			return false
		}
		seen[label] = struct{}{}
	}
	return true
}

func normalizeIssue(raw issuePayload) Issue {
	if raw.Number == 0 {
		raw.Number = raw.IID
	}
	if raw.Body == "" {
		raw.Body = raw.Description
	}
	if raw.WebURL == "" {
		raw.WebURL = raw.HTMLURL
	}
	author := raw.Author.Username
	if author == "" {
		author = raw.User.Login
	}
	return Issue{
		Number:      raw.Number,
		Title:       raw.Title,
		Body:        raw.Body,
		State:       raw.State,
		StateReason: raw.StateReason,
		WebURL:      raw.WebURL,
		Author:      author,
		Labels:      parseLabels(raw.Labels),
		CreatedAt:   raw.CreatedAt,
		UpdatedAt:   raw.UpdatedAt,
	}
}

func normalizePullRequest(raw pullRequestPayload) PullRequest {
	if raw.Number == 0 {
		raw.Number = raw.IID
	}
	if raw.Body == "" {
		raw.Body = raw.Description
	}
	if raw.WebURL == "" {
		raw.WebURL = raw.HTMLURL
	}
	author := raw.Author.Username
	if author == "" {
		author = raw.User.Login
	}
	sourceBranch := raw.SourceBranch
	if sourceBranch == "" {
		sourceBranch = raw.Head.Ref
	}
	targetBranch := raw.TargetBranch
	if targetBranch == "" {
		targetBranch = raw.Base.Ref
	}
	return PullRequest{
		Number:       raw.Number,
		Title:        raw.Title,
		Body:         raw.Body,
		State:        raw.State,
		WebURL:       raw.WebURL,
		Author:       author,
		SourceBranch: sourceBranch,
		TargetBranch: targetBranch,
		Draft:        raw.Draft || raw.WorkInProgress,
		Labels:       parseLabels(raw.Labels),
		CreatedAt:    raw.CreatedAt,
		UpdatedAt:    raw.UpdatedAt,
	}
}

func normalizeComment(raw commentPayload) Comment {
	id := ""
	if json.Unmarshal(raw.ID, &id) != nil {
		var number int64
		_ = json.Unmarshal(raw.ID, &number)
		if number != 0 {
			id = fmt.Sprint(number)
		}
	}
	author := raw.Author.Username
	if author == "" {
		author = raw.Author.Name
	}
	if author == "" {
		author = raw.User.Login
	}
	if author == "" {
		author = raw.User.Name
	}
	updatedAt := raw.UpdatedAt
	if updatedAt.IsZero() {
		updatedAt = raw.CreatedAt
	}
	return Comment{
		ID:        id,
		Author:    author,
		Body:      raw.Body,
		CreatedAt: raw.CreatedAt,
		UpdatedAt: updatedAt,
	}
}

func parseLabels(raw json.RawMessage) []string {
	if len(raw) == 0 || string(raw) == "null" {
		return []string{}
	}
	var names []string
	if err := json.Unmarshal(raw, &names); err == nil {
		result := make([]string, 0, len(names))
		for _, name := range names {
			if trimmed := strings.TrimSpace(name); trimmed != "" {
				result = append(result, trimmed)
			}
		}
		return result
	}
	var objects []struct {
		Name string `json:"name"`
	}
	if err := json.Unmarshal(raw, &objects); err == nil {
		result := make([]string, 0, len(objects))
		for _, item := range objects {
			if trimmed := strings.TrimSpace(item.Name); trimmed != "" {
				result = append(result, trimmed)
			}
		}
		return result
	}
	return []string{}
}

func validPage(page, perPage int) bool {
	return page > 0 && perPage > 0 && perPage <= 100
}

func escapePath(path string) string {
	parts := strings.Split(path, "/")
	for i := range parts {
		parts[i] = url.PathEscape(parts[i])
	}
	return strings.Join(parts, "/")
}

func validProjectPath(path string) bool {
	if path == "" || strings.ContainsAny(path, "?#\\") {
		return false
	}
	for _, part := range strings.Split(path, "/") {
		if part == "" || part == "." || part == ".." {
			return false
		}
	}
	return true
}
func (c *client) get(ctx context.Context, token Token, path string, target any) error {
	return c.request(ctx, token, http.MethodGet, path, nil, target)
}

func (c *client) request(ctx context.Context, token Token, method, path string, body any, target any) error {
	base, err := url.Parse(c.baseURL)
	validScheme := base != nil && (base.Scheme == "https" || (c.name == "gitlab" && base.Scheme == "http"))
	if err != nil || !validScheme || base.Host == "" || base.User != nil || base.RawQuery != "" || base.Fragment != "" {
		return ErrUnavailable
	}
	endpoint := strings.TrimRight(c.baseURL, "/") + path
	if c.name == "gitee" {
		parsed, parseErr := url.Parse(endpoint)
		if parseErr != nil {
			return ErrUnavailable
		}
		query := parsed.Query()
		query.Set("access_token", token.AccessToken)
		parsed.RawQuery = query.Encode()
		endpoint = parsed.String()
	}
	var requestBody io.Reader
	if body != nil {
		encoded, marshalErr := json.Marshal(body)
		if marshalErr != nil {
			return ErrUnavailable
		}
		requestBody = bytes.NewReader(encoded)
	}
	req, err := http.NewRequestWithContext(ctx, method, endpoint, requestBody)
	if err != nil {
		return ErrUnavailable
	}
	if body != nil {
		req.Header.Set("Content-Type", "application/json")
	}
	if c.name == "gitlab" || c.name == "github" {
		req.Header.Set("Authorization", "Bearer "+token.AccessToken)
	}
	if (c.name == "gitlab" || c.name == "github") && token.AccessToken == "" {
		return ErrUnavailable
	}
	if c.name == "github" {
		req.Header.Set("Accept", "application/vnd.github+json")
		req.Header.Set("X-GitHub-Api-Version", "2022-11-28")
	}
	resp, err := c.http.Do(req)
	if err != nil {
		return ErrUnavailable
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return ErrNotFound
	}
	if resp.StatusCode == http.StatusUnauthorized {
		_, _ = io.Copy(io.Discard, resp.Body)
		return ErrUnauthorized
	}
	if resp.StatusCode == http.StatusForbidden {
		_, _ = io.Copy(io.Discard, resp.Body)
		return ErrForbidden
	}
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		_, _ = io.Copy(io.Discard, resp.Body)
		return ErrUnavailable
	}
	if target == nil {
		_, _ = io.Copy(io.Discard, resp.Body)
		return nil
	}
	if err := json.NewDecoder(resp.Body).Decode(target); err != nil {
		return ErrUnavailable
	}
	return nil
}

func (c *client) Configured() bool {
	parsed, err := url.Parse(c.baseURL)
	return c.clientID != "" && c.clientSecret != "" && err == nil && (parsed.Scheme == "http" || parsed.Scheme == "https") && parsed.Host != "" && parsed.User == nil && parsed.RawQuery == "" && parsed.Fragment == ""
}
func newTestClient(name, baseURL, oauthBase, clientID, clientSecret string, httpClient *http.Client) Client {
	return &client{name: name, baseURL: strings.TrimRight(baseURL, "/"), oauthBase: strings.TrimRight(oauthBase, "/"), clientID: clientID, clientSecret: clientSecret, http: httpClient}
}
