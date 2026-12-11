package model

import "time"

type Repository struct {
	ID                string    `json:"id"`
	OwnerID           string    `json:"-"`
	Kind              string    `json:"kind"`
	Purposes          []string  `json:"purposes"`
	Provider          string    `json:"provider"`
	ProjectPath       string    `json:"project_path"`
	ProviderProjectID string    `json:"provider_project_id"`
	Name              string    `json:"name"`
	WebURL            string    `json:"web_url"`
	CloneURL          string    `json:"clone_url"`
	DefaultBranch     string    `json:"default_branch"`
	Description       string    `json:"description"`
	TechStack         []string  `json:"tech_stack"`
	AgentImage        string    `json:"agent_image"`
	CreatedAt         time.Time `json:"created_at"`
}

type RepositoryCandidate struct {
	Provider          string   `json:"provider"`
	ProviderProjectID string   `json:"provider_project_id"`
	ProjectPath       string   `json:"project_path"`
	Name              string   `json:"name"`
	WebURL            string   `json:"web_url"`
	CloneURL          string   `json:"clone_url"`
	DefaultBranch     string   `json:"default_branch"`
	Description       string   `json:"description"`
	Registered        bool     `json:"registered"`
	Purposes          []string `json:"purposes"`
}

type RepositoryUpsertResult struct {
	Repository Repository `json:"repository"`
	Created    bool       `json:"created"`
}

type RepositoryBatchResult struct {
	Items   []Repository `json:"items"`
	Created int          `json:"created"`
	Updated int          `json:"updated"`
}

type RepositoryIssueCandidate struct {
	Number    int       `json:"number"`
	Title     string    `json:"title"`
	State     string    `json:"state"`
	Author    string    `json:"author"`
	Labels    []string  `json:"labels"`
	WebURL    string    `json:"web_url"`
	UpdatedAt time.Time `json:"updated_at"`
	Imported  bool      `json:"imported"`
}

type RepositoryIssuePage struct {
	Items   []RepositoryIssueCandidate `json:"items"`
	Page    int                        `json:"page"`
	PerPage int                        `json:"per_page"`
	HasMore bool                       `json:"has_more"`
}

type RepositoryPullRequest struct {
	Number    int       `json:"number"`
	Title     string    `json:"title"`
	State     string    `json:"state"`
	Author    string    `json:"author"`
	WebURL    string    `json:"web_url"`
	UpdatedAt time.Time `json:"updated_at"`
}

type RepositoryPullRequestPage struct {
	Items   []RepositoryPullRequest `json:"items"`
	Page    int                     `json:"page"`
	PerPage int                     `json:"per_page"`
	HasMore bool                    `json:"has_more"`
}

type RepositoryComment struct {
	ID        string    `json:"id"`
	Author    string    `json:"author"`
	Body      string    `json:"body"`
	CreatedAt time.Time `json:"created_at"`
	UpdatedAt time.Time `json:"updated_at"`
}

type RepositoryIssueDetail struct {
	Number         int                 `json:"number"`
	Title          string              `json:"title"`
	Body           string              `json:"body"`
	State          string              `json:"state"`
	Author         string              `json:"author"`
	Labels         []string            `json:"labels"`
	WebURL         string              `json:"web_url"`
	CreatedAt      time.Time           `json:"created_at"`
	UpdatedAt      time.Time           `json:"updated_at"`
	Imported       bool                `json:"imported"`
	IssuePlanID    string              `json:"issue_plan_id,omitempty"`
	LiveSyncFailed bool                `json:"live_sync_failed,omitempty"`
	Comments       []RepositoryComment `json:"comments"`
}

type RepositoryPullRequestDetail struct {
	Number       int                 `json:"number"`
	Title        string              `json:"title"`
	Body         string              `json:"body"`
	State        string              `json:"state"`
	Author       string              `json:"author"`
	Labels       []string            `json:"labels"`
	SourceBranch string              `json:"source_branch"`
	TargetBranch string              `json:"target_branch"`
	Draft        bool                `json:"draft"`
	WebURL       string              `json:"web_url"`
	CreatedAt    time.Time           `json:"created_at"`
	UpdatedAt    time.Time           `json:"updated_at"`
	Comments     []RepositoryComment `json:"comments"`
}

type IssueBatchResult struct {
	Items   []IssuePlan `json:"items"`
	Created int         `json:"created"`
	Updated int         `json:"updated"`
}

type IssuePlan struct {
	ID                string     `json:"id"`
	OwnerID           string     `json:"-"`
	Provider          string     `json:"provider"`
	ProjectPath       string     `json:"project_path"`
	ProviderProjectID string     `json:"provider_project_id"`
	IssueIID          int        `json:"issue_iid"`
	Title             string     `json:"title"`
	Description       string     `json:"description"`
	GitLabState       string     `json:"state"`
	Labels            []string   `json:"labels"`
	StateReason       string     `json:"state_reason,omitempty"`
	SourceUpdatedAt   *time.Time `json:"source_updated_at,omitempty"`
	SourceSyncedAt    *time.Time `json:"source_synced_at,omitempty"`
	WebURL            string     `json:"web_url"`
	Status            string     `json:"status"`
	WorkflowRevision  int        `json:"workflow_revision"`
	CreatedAt         time.Time  `json:"created_at"`
	UpdatedAt         time.Time  `json:"updated_at"`
	Subtasks          []Subtask  `json:"subtasks,omitempty"`
}

type IssueStateSyncResult struct {
	Checked int `json:"checked"`
	Updated int `json:"updated"`
	Failed  int `json:"failed"`
}

type IssueLabelInfo struct {
	Name        string `json:"name"`
	Color       string `json:"color"`
	Description string `json:"description"`
}

type IssueLabelCatalog struct {
	Selected  []string         `json:"selected"`
	Available []IssueLabelInfo `json:"available"`
}

type Subtask struct {
	ID             string    `json:"id"`
	IssuePlanID    string    `json:"issue_plan_id"`
	Title          string    `json:"title"`
	Prompt         string    `json:"prompt"`
	RepositoryID   string    `json:"repository_id"`
	RepositoryName string    `json:"repository_name"`
	ExecutionWave  int       `json:"execution_wave"`
	SortOrder      int       `json:"sort_order"`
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
	Providers []ProviderSettings `json:"providers"`
	LLM       LLMSettings        `json:"llm"`
	Policy    PolicySettings     `json:"policy"`
}

type ProviderSettings struct {
	Provider   string `json:"provider"`
	Name       string `json:"name"`
	Configured bool   `json:"configured"`
	Connected  bool   `json:"connected"`
	BaseURL    string `json:"base_url,omitempty"`
	Account    string `json:"account,omitempty"`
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

type LLMGatewayConfig struct {
	Configured      bool       `json:"configured"`
	Source          string     `json:"source"`
	BaseURL         string     `json:"base_url"`
	HasAPIKey       bool       `json:"has_api_key"`
	APIKeyHint      string     `json:"api_key_hint,omitempty"`
	AvailableModels []string   `json:"available_models"`
	DefaultModel    string     `json:"default_model"`
	SplitModel      string     `json:"split_model"`
	CodingModel     string     `json:"coding_model"`
	ReviewModel     string     `json:"review_model"`
	UpdatedAt       *time.Time `json:"updated_at,omitempty"`
}

type LLMGatewayConfigInput struct {
	BaseURL         string   `json:"base_url"`
	APIKey          string   `json:"api_key"`
	ClearAPIKey     bool     `json:"clear_api_key"`
	AvailableModels []string `json:"available_models"`
	DefaultModel    string   `json:"default_model"`
	SplitModel      string   `json:"split_model"`
	CodingModel     string   `json:"coding_model"`
	ReviewModel     string   `json:"review_model"`
}

type LLMGatewayTestInput struct {
	Protocol string `json:"protocol"`
	BaseURL  string `json:"base_url"`
	APIKey   string `json:"api_key"`
}

type LLMGatewayTestResult struct {
	OK        bool     `json:"ok"`
	LatencyMS int64    `json:"latency_ms"`
	Models    []string `json:"models"`
	Message   string   `json:"message"`
}

type StoredLLMGatewayConfig struct {
	UserID          string
	BaseURL         string
	APIKeyEncrypted []byte
	APIKeyHint      string
	AvailableModels []string
	DefaultModel    string
	SplitModel      string
	CodingModel     string
	ReviewModel     string
	UpdatedAt       time.Time
}

// LLMGatewayConnection is one user-owned upstream connection. Protocol is one of
// openai, anthropic, or gemini. Plaintext API keys are never returned.
type LLMGatewayConnection struct {
	ID              string     `json:"id"`
	Name            string     `json:"name"`
	Protocol        string     `json:"protocol"`
	BaseURL         string     `json:"base_url"`
	HasAPIKey       bool       `json:"has_api_key"`
	APIKeyHint      string     `json:"api_key_hint,omitempty"`
	AvailableModels []string   `json:"available_models"`
	CreatedAt       *time.Time `json:"created_at,omitempty"`
	UpdatedAt       *time.Time `json:"updated_at,omitempty"`
}

type LLMGatewayConnectionInput struct {
	Name            string   `json:"name"`
	Protocol        string   `json:"protocol"`
	BaseURL         string   `json:"base_url"`
	APIKey          string   `json:"api_key"`
	ClearAPIKey     bool     `json:"clear_api_key"`
	AvailableModels []string `json:"available_models"`
}

type StoredLLMGatewayConnection struct {
	ID              string
	UserID          string
	Name            string
	Protocol        string
	BaseURL         string
	APIKeyEncrypted []byte
	APIKeyHint      string
	AvailableModels []string
	CreatedAt       time.Time
	UpdatedAt       time.Time
}

type LLMGatewayClientKey struct {
	ID         string     `json:"id"`
	Name       string     `json:"name"`
	KeyPrefix  string     `json:"key_prefix"`
	CreatedAt  time.Time  `json:"created_at"`
	RevokedAt  *time.Time `json:"revoked_at,omitempty"`
	LastUsedAt *time.Time `json:"last_used_at,omitempty"`
}

type LLMGatewayClientKeyCreated struct {
	LLMGatewayClientKey
	Key string `json:"key"`
}

type StoredLLMGatewayClientKey struct {
	ID         string
	UserID     string
	Name       string
	KeyHash    string
	KeyPrefix  string
	CreatedAt  time.Time
	RevokedAt  *time.Time
	LastUsedAt *time.Time
}

type LLMGatewayModel struct {
	ID           string `json:"id"`
	ConnectionID string `json:"connection_id"`
	Connection   string `json:"connection_name"`
	Protocol     string `json:"protocol"`
}

type LLMGatewayMessage struct {
	Role    string `json:"role"`
	Content string `json:"content"`
}

type LLMGatewayChatInput struct {
	Model       string              `json:"model"`
	Messages    []LLMGatewayMessage `json:"messages"`
	Temperature *float64            `json:"temperature,omitempty"`
	MaxTokens   int                 `json:"max_tokens,omitempty"`
}

type LLMGatewayChatOutput struct {
	ID           string
	Model        string
	Text         string
	FinishReason string
	InputTokens  int
	OutputTokens int
}

type LLMGatewayError struct {
	Status  int
	Code    string
	Message string
}

func (e *LLMGatewayError) Error() string { return e.Message }
