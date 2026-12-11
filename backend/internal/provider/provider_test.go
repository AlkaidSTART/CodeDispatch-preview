package provider

import (
	"context"
	"errors"
	"fmt"
	"net/http"
	"net/http/httptest"
	"net/url"
	"strings"
	"testing"
	"time"
)

func TestProviderParsesGitHubProjectAndIssue(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Header.Get("Authorization") != "Bearer personal-token" {
			t.Errorf("authorization header=%q", r.Header.Get("Authorization"))
		}
		switch r.URL.Path {
		case "/repos/owner/repo":
			_, _ = w.Write([]byte(`{"id":987,"full_name":"owner/repo","name":"repo","html_url":"https://github.com/owner/repo","clone_url":"https://github.com/owner/repo.git","default_branch":"main"}`))
		case "/repos/owner/repo/issues/17":
			_, _ = w.Write([]byte(`{"number":17,"title":"Fix issue","body":"Details","state":"closed","state_reason":"completed","html_url":"https://github.com/owner/repo/issues/17","updated_at":"2026-12-11T08:00:00Z"}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()
	client := NewTestClient("github", server.URL, "https://github.com", "id", "secret", server.Client())
	project, err := client.GetProject(context.Background(), Token{AccessToken: "personal-token"}, "owner/repo")
	if err != nil {
		t.Fatal(err)
	}
	if project.ID != "987" || project.Path != "owner/repo" || project.DefaultBranch != "main" {
		t.Fatalf("project=%+v", project)
	}
	issue, err := client.GetIssue(context.Background(), Token{AccessToken: "personal-token"}, "owner/repo", 17)
	if err != nil {
		t.Fatal(err)
	}
	if issue.Number != 17 || issue.Body != "Details" || issue.State != "closed" || issue.StateReason != "completed" || issue.UpdatedAt.IsZero() || issue.WebURL != "https://github.com/owner/repo/issues/17" {
		t.Fatalf("issue=%+v", issue)
	}
}
func TestProviderEscapesPathSegments(t *testing.T) {
	var calls int
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		calls++
		w.WriteHeader(http.StatusNotFound)
	}))
	defer server.Close()
	client := NewTestClient("github", server.URL, "https://github.com", "id", "secret", server.Client())
	_, err := client.GetProject(context.Background(), Token{AccessToken: "token"}, "owner/../private")
	if err != ErrInvalid {
		t.Fatalf("unsafe project path error=%v", err)
	}
	_, err = client.GetIssue(context.Background(), Token{AccessToken: "token"}, "owner/repo", 0)
	if err != ErrInvalid {
		t.Fatalf("invalid Issue number error=%v", err)
	}
	if calls != 0 {
		t.Fatalf("unsafe paths made %d provider calls", calls)
	}
}
func TestGitHubAuthorizationURLEncodesStateAndRedirect(t *testing.T) {
	client := NewTestClient("github", "https://api.github.com", "https://github.com", "client id", "secret", http.DefaultClient)
	target := client.AuthorizationURL("opaque-state", "https://service.test/api/v1/auth/github/callback")
	if target != "https://github.com/login/oauth/authorize?client_id=client+id&redirect_uri=https%3A%2F%2Fservice.test%2Fapi%2Fv1%2Fauth%2Fgithub%2Fcallback&scope=repo+read%3Auser+user%3Aemail&state=opaque-state" {
		t.Fatalf("authorization URL=%s", target)
	}
}

func TestGitHubRefreshTokenUsesOAuthEndpointAndReturnsRotatedTokens(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.Method != http.MethodPost || r.URL.Path != "/login/oauth/access_token" {
			t.Errorf("request=%s %s", r.Method, r.URL.Path)
		}
		if err := r.ParseForm(); err != nil {
			t.Fatal(err)
		}
		if r.Form.Get("client_id") != "id" || r.Form.Get("client_secret") != "secret" || r.Form.Get("refresh_token") != "refresh-old" || r.Form.Get("grant_type") != "refresh_token" {
			t.Errorf("form=%v", r.Form)
		}
		_, _ = w.Write([]byte(`{"access_token":"access-new","refresh_token":"refresh-new","expires_in":28800}`))
	}))
	defer server.Close()

	client := NewTestClient("github", server.URL, server.URL, "id", "secret", server.Client())
	token, err := client.RefreshToken(context.Background(), "refresh-old")
	if err != nil {
		t.Fatal(err)
	}
	if token.AccessToken != "access-new" || token.RefreshToken != "refresh-new" {
		t.Fatalf("token=%+v", token)
	}
	if token.ExpiresAt == nil || !token.ExpiresAt.After(time.Now().Add(7*time.Hour)) {
		t.Fatalf("expiry=%v", token.ExpiresAt)
	}
}

func TestGitHubRefreshTokenMapsRejectedRefreshToken(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		_, _ = w.Write([]byte(`{"error":"bad_refresh_token","error_description":"The refresh token is invalid."}`))
	}))
	defer server.Close()

	client := NewTestClient("github", server.URL, server.URL, "id", "secret", server.Client())
	_, err := client.RefreshToken(context.Background(), "refresh-old")
	if !errors.Is(err, ErrUnauthorized) {
		t.Fatalf("error=%v, want ErrUnauthorized", err)
	}
}

func TestProviderMapsUnauthorizedResponse(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.WriteHeader(http.StatusUnauthorized)
		_, _ = w.Write([]byte(`{"message":"Bad credentials"}`))
	}))
	defer server.Close()

	client := NewTestClient("github", server.URL, server.URL, "id", "secret", server.Client())
	_, err := client.GetProject(context.Background(), Token{AccessToken: "expired"}, "owner/repo")
	if !errors.Is(err, ErrUnauthorized) {
		t.Fatalf("error=%v, want ErrUnauthorized", err)
	}
}

func TestGiteeUsesAccessTokenQueryAndNormalizesIssue(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Query().Get("access_token") != "personal token" {
			t.Errorf("access_token=%q", r.URL.Query().Get("access_token"))
		}
		if r.URL.Path != "/repos/team/project/issues/9" {
			t.Errorf("path=%s", r.URL.Path)
		}
		_, _ = w.Write([]byte(`{"number":9,"title":"Gitee issue","body":"Body","state":"open","html_url":"https://gitee.com/team/project/issues/9"}`))
	}))
	defer server.Close()
	client := NewTestClient("gitee", server.URL, "https://gitee.com", "id", "secret", server.Client())
	issue, err := client.GetIssue(context.Background(), Token{AccessToken: "personal token"}, "team/project", 9)
	if err != nil {
		t.Fatal(err)
	}
	if issue.Number != 9 || issue.Title != "Gitee issue" || issue.WebURL != "https://gitee.com/team/project/issues/9" {
		t.Fatalf("issue=%+v", issue)
	}
}

func TestGitLabOAuthUsesBearerTokenAndReadScopes(t *testing.T) {
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/oauth/token":
			_ = r.ParseForm()
			if r.Form.Get("code") != "one-time-code" {
				t.Errorf("code=%q", r.Form.Get("code"))
			}
			_, _ = w.Write([]byte(`{"access_token":"user-oauth-token","token_type":"Bearer"}`))
		case "/api/v4/user":
			if r.Header.Get("Authorization") != "Bearer user-oauth-token" {
				t.Errorf("authorization=%q", r.Header.Get("Authorization"))
			}
			_, _ = w.Write([]byte(`{"id":123,"username":"dev"}`))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()
	client := NewTestClient("gitlab", server.URL, server.URL, "client", "secret", server.Client())
	authURL, err := url.Parse(client.AuthorizationURL("state", "http://localhost:5173/api/v1/auth/gitlab/callback"))
	if err != nil {
		t.Fatal(err)
	}
	if authURL.Query().Get("scope") != "read_user read_api read_repository" {
		t.Fatalf("scope=%q", authURL.Query().Get("scope"))
	}
	token, err := client.ExchangeCode(context.Background(), "one-time-code", "http://localhost:5173/api/v1/auth/gitlab/callback")
	if err != nil {
		t.Fatal(err)
	}
	identity, err := client.CurrentUser(context.Background(), token)
	if err != nil {
		t.Fatal(err)
	}
	if identity.ID != "123" || identity.Username != "dev" {
		t.Fatalf("identity=%+v", identity)
	}
}

func TestGitHubListProjectsPaginatesAndNormalizesRepositories(t *testing.T) {
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		if r.URL.Path != "/user/repos" {
			t.Errorf("path=%s", r.URL.Path)
		}
		if r.URL.Query().Get("affiliation") != "owner,collaborator,organization_member" {
			t.Errorf("affiliation=%s", r.URL.Query().Get("affiliation"))
		}
		page := r.URL.Query().Get("page")
		if page == "1" {
			var items strings.Builder
			items.WriteByte('[')
			for index := 0; index < 100; index++ {
				if index > 0 {
					items.WriteByte(',')
				}
				fmt.Fprintf(&items, `{"id":%d,"full_name":"team/repo-%d","name":"repo-%d","html_url":"https://github.test/team/repo-%d","clone_url":"https://github.test/team/repo-%d.git","default_branch":"main"}`, index+1, index, index, index, index)
			}
			items.WriteByte(']')
			_, _ = w.Write([]byte(items.String()))
			return
		}
		_, _ = w.Write([]byte(`[{"id":101,"full_name":"team/final","name":"final","html_url":"https://github.test/team/final","clone_url":"https://github.test/team/final.git","default_branch":"trunk"}]`))
	}))
	defer server.Close()

	client := NewTestClient("github", server.URL, "https://github.com", "id", "secret", server.Client())
	projects, err := client.ListProjects(context.Background(), Token{AccessToken: "token"})
	if err != nil {
		t.Fatal(err)
	}
	if len(projects) != 101 {
		t.Fatalf("projects=%d", len(projects))
	}
	if projects[100].ID != "101" || projects[100].Path != "team/final" || projects[100].CloneURL != "https://github.test/team/final.git" || projects[100].DefaultBranch != "trunk" {
		t.Fatalf("last project=%+v", projects[100])
	}
}

func TestGitLabAndGiteeListProjectsUseProviderEndpoints(t *testing.T) {
	for _, test := range []struct {
		name, path string
	}{
		{name: "gitlab", path: "/api/v4/projects"},
		{name: "gitee", path: "/user/repos"},
	} {
		t.Run(test.name, func(t *testing.T) {
			server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				if r.URL.Path != test.path {
					t.Errorf("path=%s", r.URL.Path)
				}
				if test.name == "gitlab" && r.URL.Query().Get("membership") != "true" {
					t.Errorf("membership=%s", r.URL.Query().Get("membership"))
				}
				if test.name == "gitee" && r.URL.Query().Get("access_token") != "token" {
					t.Errorf("access_token=%s", r.URL.Query().Get("access_token"))
				}
				_, _ = w.Write([]byte(`[{"id":7,"path_with_namespace":"team/repo","full_name":"team/repo","name":"repo","web_url":"https://code.test/team/repo","http_url_to_repo":"https://code.test/team/repo.git","default_branch":"main"}]`))
			}))
			defer server.Close()
			client := NewTestClient(test.name, server.URL, "https://oauth.test", "id", "secret", server.Client())
			projects, err := client.ListProjects(context.Background(), Token{AccessToken: "token"})
			if err != nil {
				t.Fatal(err)
			}
			if len(projects) != 1 || projects[0].Path != "team/repo" {
				t.Fatalf("projects=%+v", projects)
			}
		})
	}
}

func TestProviderListsOpenIssuesAndPullRequests(t *testing.T) {
	for _, test := range []struct {
		name, issuePath, pullPath, state, issueBody, pullBody string
	}{
		{
			name:      "github",
			issuePath: "/repos/team/repo/issues",
			pullPath:  "/repos/team/repo/pulls",
			state:     "open",
			issueBody: `[{"number":17,"title":"Issue 17","state":"open","html_url":"https://github.test/team/repo/issues/17","updated_at":"2026-12-11T08:00:00Z","user":{"login":"alice"}},{"number":18,"title":"Pull 18","state":"open","html_url":"https://github.test/team/repo/pull/18","updated_at":"2026-12-11T09:00:00Z","pull_request":{}}]`,
			pullBody:  `[{"number":18,"title":"Pull 18","state":"open","html_url":"https://github.test/team/repo/pull/18","updated_at":"2026-12-11T09:00:00Z","user":{"login":"bob"}}]`,
		},
		{
			name:      "gitlab",
			issuePath: "/api/v4/projects/team%2Frepo/issues",
			pullPath:  "/api/v4/projects/team%2Frepo/merge_requests",
			state:     "opened",
			issueBody: `[{"iid":7,"title":"Issue 7","state":"opened","web_url":"https://gitlab.test/team/repo/-/issues/7","updated_at":"2026-12-11T08:00:00Z","author":{"username":"carol"}}]`,
			pullBody:  `[{"iid":8,"title":"Merge 8","state":"opened","web_url":"https://gitlab.test/team/repo/-/merge_requests/8","updated_at":"2026-12-11T09:00:00Z","author":{"username":"dave"}}]`,
		},
		{
			name:      "gitee",
			issuePath: "/repos/team/repo/issues",
			pullPath:  "/repos/team/repo/pulls",
			state:     "open",
			issueBody: `[{"number":9,"title":"Issue 9","state":"open","html_url":"https://gitee.test/team/repo/issues/9","updated_at":"2026-12-11T08:00:00Z","user":{"login":"erin"}}]`,
			pullBody:  `[{"number":10,"title":"Pull 10","state":"open","html_url":"https://gitee.test/team/repo/pulls/10","updated_at":"2026-12-11T09:00:00Z","user":{"login":"frank"}}]`,
		},
	} {
		t.Run(test.name, func(t *testing.T) {
			server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				path := r.URL.EscapedPath()
				if path != test.issuePath && path != test.pullPath {
					http.NotFound(w, r)
					return
				}
				if r.URL.Query().Get("state") != test.state {
					t.Errorf("state=%q", r.URL.Query().Get("state"))
				}
				if r.URL.Query().Get("per_page") != "20" || r.URL.Query().Get("page") != "2" {
					t.Errorf("pagination query=%s", r.URL.RawQuery)
				}
				if path == test.issuePath {
					_, _ = w.Write([]byte(test.issueBody))
					return
				}
				_, _ = w.Write([]byte(test.pullBody))
			}))
			defer server.Close()

			client := NewTestClient(test.name, server.URL, "https://oauth.test", "id", "secret", server.Client())
			issues, hasMoreIssues, err := client.ListIssues(context.Background(), Token{AccessToken: "token"}, "team/repo", 2, 20)
			if err != nil {
				t.Fatal(err)
			}
			if len(issues) != 1 || issues[0].Title == "" || issues[0].Author == "" || issues[0].UpdatedAt.IsZero() || issues[0].WebURL == "" {
				t.Fatalf("issues=%+v", issues)
			}
			if hasMoreIssues {
				t.Fatal("expected no additional Issue page")
			}
			pulls, hasMorePulls, err := client.ListPullRequests(context.Background(), Token{AccessToken: "token"}, "team/repo", 2, 20)
			if err != nil {
				t.Fatal(err)
			}
			if len(pulls) != 1 || pulls[0].Title == "" || pulls[0].Author == "" || pulls[0].UpdatedAt.IsZero() || pulls[0].WebURL == "" {
				t.Fatalf("pull requests=%+v", pulls)
			}
			if hasMorePulls {
				t.Fatal("expected no additional PR page")
			}
		})
	}
}
