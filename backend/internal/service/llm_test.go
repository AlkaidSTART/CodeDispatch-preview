package service

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"codedispatch-preview/internal/auth"
	"codedispatch-preview/internal/config"
	"codedispatch-preview/internal/model"
	"codedispatch-preview/internal/repository"
)

type memoryLLMStore struct {
	Store
	configs     map[string]model.StoredLLMGatewayConfig
	connections map[string]model.StoredLLMGatewayConnection
	clientKeys  map[string]model.StoredLLMGatewayClientKey
}

func (m *memoryLLMStore) ListCredentials(context.Context, string) ([]auth.Credential, error) {
	return nil, nil
}

func (m *memoryLLMStore) GetLLMGatewayConfig(_ context.Context, userID string) (model.StoredLLMGatewayConfig, error) {
	cfg, ok := m.configs[userID]
	if !ok {
		return model.StoredLLMGatewayConfig{}, repository.ErrNotFound
	}
	return cfg, nil
}

func (m *memoryLLMStore) UpsertLLMGatewayConfig(_ context.Context, userID string, cfg model.StoredLLMGatewayConfig) (model.StoredLLMGatewayConfig, error) {
	cfg.UserID = userID
	cfg.UpdatedAt = time.Now().UTC()
	m.configs[userID] = cfg
	return cfg, nil
}

func newLLMTestApp(t *testing.T, llmCfg config.LLMConfig) (*App, *memoryLLMStore) {
	t.Helper()
	store := &memoryLLMStore{configs: map[string]model.StoredLLMGatewayConfig{}, connections: map[string]model.StoredLLMGatewayConnection{}, clientKeys: map[string]model.StoredLLMGatewayClientKey{}}
	cfg := &config.Config{
		Auth: config.AuthConfig{
			EncryptionKey: "12345678901234567890123456789012",
		},
		LLM: llmCfg,
	}
	return New(store, nil, cfg), store
}

func TestLLMGatewayConfigFallbackAndEncryptionLifecycle(t *testing.T) {
	app, store := newLLMTestApp(t, config.LLMConfig{
		BaseURL:      "https://env-gw.example.com/v1",
		APIKey:       "sk-env-secret-9999",
		DefaultModel: "gpt-4.1",
	})
	ctx := auth.WithUserID(context.Background(), "user-1")

	// 1. Falls back to env config before user saves one
	got, err := app.GetLLMGatewayConfig(ctx)
	if err != nil {
		t.Fatalf("GetLLMGatewayConfig env fallback error: %v", err)
	}
	if !got.Configured || got.Source != "env" || got.BaseURL != "https://env-gw.example.com/v1" || got.APIKeyHint != "sk-...9999" {
		t.Fatalf("unexpected env fallback config: %+v", got)
	}

	// 2. Rejects invalid base URL
	if _, err := app.SaveLLMGatewayConfig(ctx, model.LLMGatewayConfigInput{
		BaseURL: "ftp://invalid.example.com",
	}); err != ErrInvalid {
		t.Fatalf("expected ErrInvalid for bad url, got %v", err)
	}

	// 3. Saves encrypted key and deduplicated models
	saved, err := app.SaveLLMGatewayConfig(ctx, model.LLMGatewayConfigInput{
		BaseURL:         "https://litellm.internal/v1/",
		APIKey:          "sk-live-abcdef1234",
		AvailableModels: []string{"claude-sonnet-4", " gpt-4.1 ", "claude-sonnet-4", ""},
		DefaultModel:    "claude-sonnet-4",
		CodingModel:     "claude-sonnet-4",
		SplitModel:      "gpt-4.1",
		ReviewModel:     "gpt-4.1",
	})
	if err != nil {
		t.Fatalf("SaveLLMGatewayConfig error: %v", err)
	}
	if !saved.Configured || saved.Source != "user" || !saved.HasAPIKey || saved.APIKeyHint != "sk-...1234" {
		t.Fatalf("unexpected saved config: %+v", saved)
	}
	if saved.BaseURL != "https://litellm.internal/v1" {
		t.Fatalf("expected trimmed base_url, got %q", saved.BaseURL)
	}
	if len(saved.AvailableModels) != 2 {
		t.Fatalf("expected 2 deduplicated models, got %v", saved.AvailableModels)
	}

	rawStored := store.configs["user-1"]
	if len(rawStored.APIKeyEncrypted) == 0 || strings.Contains(string(rawStored.APIKeyEncrypted), "sk-live-abcdef1234") {
		t.Fatalf("expected encrypted api key in storage")
	}

	// 4. Updating without api_key preserves existing encrypted key
	updated, err := app.SaveLLMGatewayConfig(ctx, model.LLMGatewayConfigInput{
		BaseURL:         "https://litellm.internal/v1",
		AvailableModels: []string{"claude-sonnet-4"},
		DefaultModel:    "claude-sonnet-4",
		CodingModel:     "deepseek-coder",
	})
	if err != nil {
		t.Fatalf("SaveLLMGatewayConfig preserve key error: %v", err)
	}
	if !updated.HasAPIKey || updated.APIKeyHint != "sk-...1234" {
		t.Fatalf("expected preserved key hint, got %+v", updated)
	}

	// 5. SettingsForUser reflects user config
	settings, err := app.SettingsForUser(ctx)
	if err != nil {
		t.Fatalf("SettingsForUser error: %v", err)
	}
	if !settings.LLM.Configured || settings.LLM.BaseURL != "https://litellm.internal/v1" || settings.LLM.DefaultModel != "deepseek-coder" {
		t.Fatalf("unexpected settings.LLM: %+v", settings.LLM)
	}

	// 6. Clearing key marks config unconfigured
	cleared, err := app.SaveLLMGatewayConfig(ctx, model.LLMGatewayConfigInput{
		BaseURL:     "https://litellm.internal/v1",
		ClearAPIKey: true,
	})
	if err != nil {
		t.Fatalf("SaveLLMGatewayConfig clear key error: %v", err)
	}
	if cleared.HasAPIKey || cleared.Configured || cleared.APIKeyHint != "" {
		t.Fatalf("expected cleared key state, got %+v", cleared)
	}
}

func TestLLMGatewayConnectivityProbe(t *testing.T) {
	var seenAuth string
	var seenPath string
	server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		seenAuth = r.Header.Get("Authorization")
		seenPath = r.URL.Path
		if seenAuth != "Bearer sk-valid-token-5678" {
			w.WriteHeader(http.StatusUnauthorized)
			return
		}
		w.Header().Set("Content-Type", "application/json")
		_ = json.NewEncoder(w).Encode(map[string]any{
			"data": []map[string]string{
				{"id": "gpt-4.1"},
				{"id": "claude-sonnet-4"},
				{"id": "gpt-4.1"},
			},
		})
	}))
	defer server.Close()

	app, _ := newLLMTestApp(t, config.LLMConfig{})
	app.SetLLMHTTPClient(server.Client())
	ctx := auth.WithUserID(context.Background(), "user-2")

	// Save key first so TestLLMGateway can decrypt and reuse it when input.APIKey is omitted
	if _, err := app.SaveLLMGatewayConfig(ctx, model.LLMGatewayConfigInput{
		BaseURL: server.URL + "/v1",
		APIKey:  "sk-valid-token-5678",
	}); err != nil {
		t.Fatalf("SaveLLMGatewayConfig error: %v", err)
	}

	result, err := app.TestLLMGateway(ctx, model.LLMGatewayTestInput{
		BaseURL: server.URL + "/v1",
	})
	if err != nil {
		t.Fatalf("TestLLMGateway error: %v", err)
	}
	if !result.OK || seenPath != "/v1/models" || seenAuth != "Bearer sk-valid-token-5678" {
		t.Fatalf("unexpected probe result: %+v (path=%s auth=%s)", result, seenPath, seenAuth)
	}
	if len(result.Models) != 2 || result.Models[0] != "claude-sonnet-4" || result.Models[1] != "gpt-4.1" {
		t.Fatalf("expected sorted deduplicated models, got %v", result.Models)
	}

	// Wrong key returns OK=false without transport error
	failed, err := app.TestLLMGateway(ctx, model.LLMGatewayTestInput{
		BaseURL: server.URL + "/v1",
		APIKey:  "sk-wrong",
	})
	if err != nil {
		t.Fatalf("expected nil error on 401 probe, got %v", err)
	}
	if failed.OK || !strings.Contains(failed.Message, "401") {
		t.Fatalf("expected auth failure result, got %+v", failed)
	}
}
