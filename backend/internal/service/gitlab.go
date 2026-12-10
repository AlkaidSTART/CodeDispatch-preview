package service

import (
	"context"
	"encoding/json"
	"fmt"
	"net/http"
	"net/url"
	"strings"
	"time"
)

type GitLabProject struct {
	ID            int64  `json:"id"`
	Path          string `json:"path_with_namespace"`
	Name          string `json:"name"`
	WebURL        string `json:"web_url"`
	HTTPURLToRepo string `json:"http_url_to_repo"`
	SSHURLToRepo  string `json:"ssh_url_to_repo"`
	DefaultBranch string `json:"default_branch"`
	Description   string `json:"description"`
}

type GitLabIssue struct {
	IID         int    `json:"iid"`
	Title       string `json:"title"`
	Description string `json:"description"`
	State       string `json:"state"`
	WebURL      string `json:"web_url"`
}

type GitLabClient struct {
	baseURL string
	token   string
	client  *http.Client
}

func NewGitLabClient(baseURL, token string) *GitLabClient {
	return &GitLabClient{baseURL: strings.TrimRight(baseURL, "/"), token: token, client: &http.Client{Timeout: 10 * time.Second}}
}

func (g *GitLabClient) GetProject(ctx context.Context, projectPath string) (GitLabProject, error) {
	var project GitLabProject
	err := g.getJSON(ctx, "/projects/"+url.PathEscape(projectPath), &project)
	if err != nil {
		return GitLabProject{}, err
	}
	return project, nil
}

func (g *GitLabClient) GetIssue(ctx context.Context, projectID int64, iid int) (GitLabIssue, error) {
	var issue GitLabIssue
	err := g.getJSON(ctx, fmt.Sprintf("/projects/%d/issues/%d", projectID, iid), &issue)
	if err != nil {
		return GitLabIssue{}, err
	}
	return issue, nil
}

func (g *GitLabClient) getJSON(ctx context.Context, path string, target any) error {
	base, err := url.Parse(g.baseURL)
	if err != nil || (base.Scheme != "http" && base.Scheme != "https") || base.Host == "" || base.User != nil || base.RawQuery != "" || base.Fragment != "" {
		return ErrGitLabUnavailable
	}
	endpoint := strings.TrimRight(base.String(), "/") + "/api/v4" + path
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return ErrGitLabUnavailable
	}
	req.Header.Set("PRIVATE-TOKEN", g.token)
	resp, err := g.client.Do(req)
	if err != nil {
		return ErrGitLabUnavailable
	}
	defer resp.Body.Close()
	if resp.StatusCode == http.StatusNotFound {
		return ErrGitLabNotFound
	}
	if resp.StatusCode < 200 || resp.StatusCode > 299 {
		return ErrGitLabUnavailable
	}
	if err := json.NewDecoder(resp.Body).Decode(target); err != nil {
		return ErrGitLabUnavailable
	}
	return nil
}
