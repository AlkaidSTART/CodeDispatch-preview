package service

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"sort"
	"strings"
	"time"

	"codedispatch-preview/internal/auth"
	"codedispatch-preview/internal/model"
	"codedispatch-preview/internal/repository"
)

type LLMGatewayStore interface {
	GetLLMGatewayConfig(context.Context, string) (model.StoredLLMGatewayConfig, error)
	UpsertLLMGatewayConfig(context.Context, string, model.StoredLLMGatewayConfig) (model.StoredLLMGatewayConfig, error)
}

func (a *App) SetLLMHTTPClient(client *http.Client) {
	a.llmClient = client
}

func (a *App) llmHTTPClient() *http.Client {
	if a.llmClient != nil {
		return a.llmClient
	}
	return &http.Client{Timeout: 10 * time.Second}
}

func (a *App) GetLLMGatewayConfig(ctx context.Context) (model.LLMGatewayConfig, error) {
	userID := auth.UserID(ctx)
	if userID != "" {
		if store, ok := a.store.(LLMGatewayStore); ok {
			stored, err := store.GetLLMGatewayConfig(ctx, userID)
			if err == nil {
				return storedLLMToModel(stored), nil
			}
			if !errors.Is(err, repository.ErrNotFound) {
				return model.LLMGatewayConfig{}, err
			}
		}
	}
	return a.envLLMGatewayConfig(), nil
}

func (a *App) SaveLLMGatewayConfig(ctx context.Context, input model.LLMGatewayConfigInput) (model.LLMGatewayConfig, error) {
	userID := strings.TrimSpace(auth.UserID(ctx))
	if userID == "" {
		return model.LLMGatewayConfig{}, auth.ErrInvalidSession
	}
	store, ok := a.store.(LLMGatewayStore)
	if !ok {
		return model.LLMGatewayConfig{}, errors.New("llm gateway config store unavailable")
	}

	baseURL := safeBaseURL(input.BaseURL)
	if baseURL == "" {
		return model.LLMGatewayConfig{}, ErrInvalid
	}

	existing, err := store.GetLLMGatewayConfig(ctx, userID)
	if err != nil && !errors.Is(err, repository.ErrNotFound) {
		return model.LLMGatewayConfig{}, err
	}

	encryptedKey := existing.APIKeyEncrypted
	keyHint := existing.APIKeyHint
	if input.ClearAPIKey {
		encryptedKey = nil
		keyHint = ""
	} else if plainKey := strings.TrimSpace(input.APIKey); plainKey != "" {
		encKey, keyErr := auth.EncryptionKey(a.cfg.Auth.EncryptionKey)
		if keyErr != nil {
			return model.LLMGatewayConfig{}, auth.ErrNotConfigured
		}
		cipherBytes, encErr := auth.Encrypt([]byte(plainKey), encKey)
		if encErr != nil {
			return model.LLMGatewayConfig{}, encErr
		}
		encryptedKey = cipherBytes
		keyHint = maskAPIKey(plainKey)
	}

	models := normalizeModelNames(input.AvailableModels)
	defaultModel := strings.TrimSpace(input.DefaultModel)
	splitModel := strings.TrimSpace(input.SplitModel)
	codingModel := strings.TrimSpace(input.CodingModel)
	reviewModel := strings.TrimSpace(input.ReviewModel)

	if len(models) > 200 || len(defaultModel) > 128 || len(splitModel) > 128 || len(codingModel) > 128 || len(reviewModel) > 128 {
		return model.LLMGatewayConfig{}, ErrInvalid
	}

	saved, err := store.UpsertLLMGatewayConfig(ctx, userID, model.StoredLLMGatewayConfig{
		UserID:          userID,
		BaseURL:         baseURL,
		APIKeyEncrypted: encryptedKey,
		APIKeyHint:      keyHint,
		AvailableModels: models,
		DefaultModel:    defaultModel,
		SplitModel:      splitModel,
		CodingModel:     codingModel,
		ReviewModel:     reviewModel,
	})
	if err != nil {
		return model.LLMGatewayConfig{}, err
	}
	return storedLLMToModel(saved), nil
}

func (a *App) TestLLMGateway(ctx context.Context, input model.LLMGatewayTestInput) (model.LLMGatewayTestResult, error) {
	userID := strings.TrimSpace(auth.UserID(ctx))
	var existing model.StoredLLMGatewayConfig
	hasExisting := false
	if userID != "" {
		if store, ok := a.store.(LLMGatewayStore); ok {
			if stored, err := store.GetLLMGatewayConfig(ctx, userID); err == nil {
				existing = stored
				hasExisting = true
			} else if !errors.Is(err, repository.ErrNotFound) {
				return model.LLMGatewayTestResult{}, err
			}
		}
	}

	baseURL := ""
	if strings.TrimSpace(input.BaseURL) != "" {
		baseURL = safeBaseURL(input.BaseURL)
		if baseURL == "" {
			return model.LLMGatewayTestResult{}, ErrInvalid
		}
	} else if hasExisting && safeBaseURL(existing.BaseURL) != "" {
		baseURL = safeBaseURL(existing.BaseURL)
	} else {
		baseURL = safeBaseURL(a.cfg.LLM.BaseURL)
	}
	if baseURL == "" {
		return model.LLMGatewayTestResult{}, ErrInvalid
	}

	apiKey := strings.TrimSpace(input.APIKey)
	if apiKey == "" && hasExisting && len(existing.APIKeyEncrypted) > 0 {
		encKey, err := auth.EncryptionKey(a.cfg.Auth.EncryptionKey)
		if err != nil {
			return model.LLMGatewayTestResult{}, auth.ErrNotConfigured
		}
		plain, err := auth.Decrypt(existing.APIKeyEncrypted, encKey)
		if err != nil {
			return model.LLMGatewayTestResult{}, err
		}
		apiKey = strings.TrimSpace(string(plain))
	}
	if apiKey == "" && !hasExisting {
		apiKey = strings.TrimSpace(a.cfg.LLM.APIKey)
	}

	endpoint := llmModelsEndpoint(baseURL)
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return model.LLMGatewayTestResult{}, ErrInvalid
	}
	req.Header.Set("Accept", "application/json")
	if apiKey != "" {
		req.Header.Set("Authorization", "Bearer "+apiKey)
	}

	started := time.Now()
	resp, err := a.llmHTTPClient().Do(req)
	latency := time.Since(started).Milliseconds()
	if err != nil {
		return model.LLMGatewayTestResult{
			OK:        false,
			LatencyMS: latency,
			Models:    []string{},
			Message:   fmt.Sprintf("无法连接网关：%v", err),
		}, nil
	}
	defer resp.Body.Close()

	body, err := io.ReadAll(io.LimitReader(resp.Body, 2<<20))
	if err != nil {
		return model.LLMGatewayTestResult{
			OK:        false,
			LatencyMS: latency,
			Models:    []string{},
			Message:   "读取网关响应失败",
		}, nil
	}
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		return model.LLMGatewayTestResult{
			OK:        false,
			LatencyMS: latency,
			Models:    []string{},
			Message:   fmt.Sprintf("网关鉴权失败（HTTP %d），请检查 API Key", resp.StatusCode),
		}, nil
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return model.LLMGatewayTestResult{
			OK:        false,
			LatencyMS: latency,
			Models:    []string{},
			Message:   fmt.Sprintf("网关返回异常状态（HTTP %d）", resp.StatusCode),
		}, nil
	}

	var parsed struct {
		Data []struct {
			ID string `json:"id"`
		} `json:"data"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return model.LLMGatewayTestResult{
			OK:        false,
			LatencyMS: latency,
			Models:    []string{},
			Message:   "网关响应不是标准的 OpenAI /models JSON 格式",
		}, nil
	}

	rawModels := make([]string, 0, len(parsed.Data))
	for _, item := range parsed.Data {
		if id := strings.TrimSpace(item.ID); id != "" {
			rawModels = append(rawModels, id)
		}
	}
	models := normalizeModelNames(rawModels)
	sort.Strings(models)

	msg := fmt.Sprintf("连接成功，发现 %d 个可用模型", len(models))
	if len(models) == 0 {
		msg = "连接成功，但网关未返回可用模型列表"
	}
	return model.LLMGatewayTestResult{
		OK:        true,
		LatencyMS: latency,
		Models:    models,
		Message:   msg,
	}, nil
}

func (a *App) envLLMGatewayConfig() model.LLMGatewayConfig {
	baseURL := safeBaseURL(a.cfg.LLM.BaseURL)
	apiKey := strings.TrimSpace(a.cfg.LLM.APIKey)
	defaultModel := strings.TrimSpace(a.cfg.LLM.DefaultModel)
	models := []string{}
	if defaultModel != "" {
		models = []string{defaultModel}
	}
	hasAny := baseURL != "" || apiKey != "" || defaultModel != ""
	source := "none"
	if hasAny {
		source = "env"
	}
	return model.LLMGatewayConfig{
		Configured:      baseURL != "" && apiKey != "" && defaultModel != "",
		Source:          source,
		BaseURL:         baseURL,
		HasAPIKey:       apiKey != "",
		APIKeyHint:      maskAPIKey(apiKey),
		AvailableModels: models,
		DefaultModel:    defaultModel,
		SplitModel:      "",
		CodingModel:     "",
		ReviewModel:     "",
	}
}

func storedLLMToModel(stored model.StoredLLMGatewayConfig) model.LLMGatewayConfig {
	models := stored.AvailableModels
	if models == nil {
		models = []string{}
	}
	baseURL := safeBaseURL(stored.BaseURL)
	hasKey := len(stored.APIKeyEncrypted) > 0
	effectiveModel := strings.TrimSpace(stored.CodingModel)
	if effectiveModel == "" {
		effectiveModel = strings.TrimSpace(stored.DefaultModel)
	}
	updatedAt := stored.UpdatedAt
	return model.LLMGatewayConfig{
		Configured:      baseURL != "" && hasKey && effectiveModel != "",
		Source:          "user",
		BaseURL:         baseURL,
		HasAPIKey:       hasKey,
		APIKeyHint:      stored.APIKeyHint,
		AvailableModels: models,
		DefaultModel:    stored.DefaultModel,
		SplitModel:      stored.SplitModel,
		CodingModel:     stored.CodingModel,
		ReviewModel:     stored.ReviewModel,
		UpdatedAt:       &updatedAt,
	}
}

func llmModelsEndpoint(baseURL string) string {
	trimmed := strings.TrimRight(strings.TrimSpace(baseURL), "/")
	if strings.HasSuffix(trimmed, "/models") {
		return trimmed
	}
	return trimmed + "/models"
}

func normalizeModelNames(items []string) []string {
	seen := make(map[string]struct{}, len(items))
	result := make([]string, 0, len(items))
	for _, item := range items {
		trimmed := strings.TrimSpace(item)
		if trimmed == "" {
			continue
		}
		if _, exists := seen[trimmed]; exists {
			continue
		}
		seen[trimmed] = struct{}{}
		result = append(result, trimmed)
	}
	return result
}

func maskAPIKey(plain string) string {
	plain = strings.TrimSpace(plain)
	if plain == "" {
		return ""
	}
	if len(plain) <= 4 {
		return "****"
	}
	if len(plain) <= 8 {
		return "****" + plain[len(plain)-4:]
	}
	return plain[:3] + "..." + plain[len(plain)-4:]
}
