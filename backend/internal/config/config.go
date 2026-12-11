package config

import (
	"os"
	"strconv"
	"strings"
	"time"

	"github.com/joho/godotenv"
)

// Config holds all application configuration loaded from environment variables.
type Config struct {
	Server    ServerConfig
	Database  DatabaseConfig
	Redis     RedisConfig
	GitLab    GitLabConfig
	GitHub    OAuthProviderConfig
	Gitee     OAuthProviderConfig
	Auth      AuthConfig
	LLM       LLMConfig
	Policy    PolicyConfig
	IssueSync IssueStateSyncConfig
}

type IssueStateSyncConfig struct {
	Interval  time.Duration
	BatchSize int
}

type PolicyConfig struct {
	MaxConcurrentRuns int
	RunTimeoutSeconds int
	AutoRetryCount    int
}

type ServerConfig struct {
	Port             string
	Mode             string // debug | release | test
	ReadTimeout      time.Duration
	WriteTimeout     time.Duration
	ShutdownTimeout  time.Duration
	CORSAllowOrigins []string
}

type DatabaseConfig struct {
	DSN string
}

type RedisConfig struct {
	Addr     string
	Password string
	DB       int
}

type GitLabConfig struct {
	BaseURL           string
	WebhookSecret     string
	AdminToken        string
	AgentToken        string
	OAuthClientID     string
	OAuthClientSecret string
}

type OAuthProviderConfig struct {
	ClientID     string
	ClientSecret string
	BaseURL      string
}

type AuthConfig struct {
	EncryptionKey               string
	CookieSecure                bool
	FrontendURL                 string
	BackendURL                  string
	LegacyDataOwnerGitLabUserID string
}

type LLMConfig struct {
	BaseURL      string
	APIKey       string
	DefaultModel string
}

// Load reads environment variables (optionally from a local .env file) and returns Config.
func Load() *Config {
	_ = godotenv.Load()

	return &Config{
		Server: ServerConfig{
			Port:             getEnv("APP_PORT", "8080"),
			Mode:             getEnv("GIN_MODE", "debug"),
			ReadTimeout:      getDuration("SERVER_READ_TIMEOUT", 15*time.Second),
			WriteTimeout:     getDuration("SERVER_WRITE_TIMEOUT", 30*time.Second),
			ShutdownTimeout:  getDuration("SERVER_SHUTDOWN_TIMEOUT", 10*time.Second),
			CORSAllowOrigins: getSlice("CORS_ALLOW_ORIGINS", []string{"http://localhost:5173"}),
		},
		Database: DatabaseConfig{
			DSN: getEnvOrEmpty("DATABASE_DSN"),
		},
		Redis: RedisConfig{
			Addr:     getEnv("REDIS_ADDR", "localhost:6379"),
			Password: getEnv("REDIS_PASSWORD", ""),
			DB:       getInt("REDIS_DB", 0),
		},
		GitLab: GitLabConfig{
			BaseURL:           getEnv("GITLAB_BASE_URL", ""),
			WebhookSecret:     getEnv("GITLAB_WEBHOOK_SECRET", ""),
			AdminToken:        getEnv("GITLAB_ADMIN_TOKEN", ""),
			AgentToken:        getEnv("GITLAB_AGENT_TOKEN", ""),
			OAuthClientID:     getEnv("GITLAB_OAUTH_CLIENT_ID", ""),
			OAuthClientSecret: getEnv("GITLAB_OAUTH_CLIENT_SECRET", ""),
		},
		GitHub: OAuthProviderConfig{
			ClientID: getEnv("GITHUB_CLIENT_ID", ""), ClientSecret: getEnv("GITHUB_CLIENT_SECRET", ""),
			BaseURL: "https://api.github.com",
		},
		Gitee: OAuthProviderConfig{
			ClientID: getEnv("GITEE_CLIENT_ID", ""), ClientSecret: getEnv("GITEE_CLIENT_SECRET", ""),
			BaseURL: "https://gitee.com/api/v5",
		},
		Auth: AuthConfig{
			EncryptionKey:               getEnv("TOKEN_ENCRYPTION_KEY", ""),
			CookieSecure:                strings.EqualFold(getEnv("COOKIE_SECURE", "false"), "true"),
			FrontendURL:                 getEnv("FRONTEND_URL", "http://localhost:5173"),
			BackendURL:                  getEnv("BACKEND_PUBLIC_URL", "http://localhost:8080"),
			LegacyDataOwnerGitLabUserID: getEnv("LEGACY_DATA_OWNER_GITLAB_USER_ID", ""),
		},
		LLM: LLMConfig{
			BaseURL:      getEnv("LLM_BASE_URL", ""),
			APIKey:       getEnv("LLM_API_KEY", ""),
			DefaultModel: getEnv("LLM_DEFAULT_MODEL", ""),
		},
		Policy: PolicyConfig{
			MaxConcurrentRuns: getInt("RUN_MAX_CONCURRENT", 2),
			RunTimeoutSeconds: getInt("RUN_TIMEOUT_SECONDS", 900),
			AutoRetryCount:    getInt("RUN_AUTO_RETRY_COUNT", 2),
		},
		IssueSync: IssueStateSyncConfig{
			Interval:  getDuration("ISSUE_STATE_SYNC_INTERVAL", 10*time.Minute),
			BatchSize: getInt("ISSUE_STATE_SYNC_BATCH_SIZE", 50),
		},
	}
}

func getEnvOrEmpty(key string) string {
	return strings.TrimSpace(os.Getenv(key))
}

func getEnv(key, fallback string) string {
	if v := strings.TrimSpace(os.Getenv(key)); v != "" {
		return v
	}
	return fallback
}

func getInt(key string, fallback int) int {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	n, err := strconv.Atoi(v)
	if err != nil {
		return fallback
	}
	return n
}

func getDuration(key string, fallback time.Duration) time.Duration {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	d, err := time.ParseDuration(v)
	if err != nil {
		return fallback
	}
	return d
}

func getSlice(key string, fallback []string) []string {
	v := strings.TrimSpace(os.Getenv(key))
	if v == "" {
		return fallback
	}
	parts := strings.Split(v, ",")
	out := make([]string, 0, len(parts))
	for _, p := range parts {
		if trimmed := strings.TrimSpace(p); trimmed != "" {
			out = append(out, trimmed)
		}
	}
	if len(out) == 0 {
		return fallback
	}
	return out
}
