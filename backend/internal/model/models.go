package model

import "time"

type Repository struct {
	ID              string    `json:"id"`
	Kind            string    `json:"kind"`
	ProjectPath     string    `json:"project_path"`
	Name            string    `json:"name"`
	WebURL          string    `json:"web_url"`
	CloneURL        string    `json:"clone_url"`
	DefaultBranch   string    `json:"default_branch"`
	Description     string    `json:"description"`
	TechStack       []string  `json:"tech_stack"`
	AgentImage      string    `json:"agent_image"`
	GitLabProjectID int64     `json:"gitlab_project_id"`
	CreatedAt       time.Time `json:"created_at"`
}

type IssuePlan struct {
	ID          string    `json:"id"`
	ProjectPath string    `json:"project_path"`
	IssueIID    int       `json:"issue_iid"`
	Title       string    `json:"title"`
	Description string    `json:"description"`
	GitLabState string    `json:"gitlab_state"`
	WebURL      string    `json:"web_url"`
	Status      string    `json:"status"`
	CreatedAt   time.Time `json:"created_at"`
	UpdatedAt   time.Time `json:"updated_at"`
	Subtasks    []Subtask `json:"subtasks,omitempty"`
}

type Subtask struct {
	ID             string    `json:"id"`
	IssuePlanID    string    `json:"issue_plan_id"`
	Title          string    `json:"title"`
	Prompt         string    `json:"prompt"`
	RepositoryID   string    `json:"repository_id"`
	RepositoryName string    `json:"repository_name"`
	Status         string    `json:"status"`
	MRURL          string    `json:"mr_url,omitempty"`
	PipelineURL    string    `json:"pipeline_url,omitempty"`
	CreatedAt      time.Time `json:"created_at"`
	UpdatedAt      time.Time `json:"updated_at"`
}

type InboxSummary struct {
	PendingPlanApproval int `json:"pending_plan_approval"`
	ReadyForReview      int `json:"ready_for_review"`
}

type ActiveRun struct {
	ID          string    `json:"id"`
	IssuePlanID string    `json:"issue_plan_id"`
	Title       string    `json:"title"`
	Repository  string    `json:"repository_name"`
	Status      string    `json:"status"`
	UpdatedAt   time.Time `json:"updated_at"`
}

type RunsSummary struct {
	Running        int         `json:"running"`
	Queued         int         `json:"queued"`
	ConcurrencyCap int         `json:"concurrency_cap"`
	ActiveRuns     []ActiveRun `json:"active_runs"`
}

type Settings struct {
	GitLab GitLabSettings `json:"gitlab"`
	LLM    LLMSettings    `json:"llm"`
	Policy PolicySettings `json:"policy"`
}

type GitLabSettings struct {
	Configured bool   `json:"configured"`
	BaseURL    string `json:"base_url,omitempty"`
}

type LLMSettings struct {
	Configured   bool   `json:"configured"`
	BaseURL      string `json:"base_url,omitempty"`
	DefaultModel string `json:"default_model,omitempty"`
}

type PolicySettings struct {
	MaxConcurrentRuns int `json:"max_concurrent_runs"`
	RunTimeoutSeconds int `json:"run_timeout_seconds"`
	AutoRetryCount    int `json:"auto_retry_count"`
}
