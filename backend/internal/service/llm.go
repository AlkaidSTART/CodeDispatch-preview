package service

import (
	"context"
	"errors"
	"net/http"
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
	protocol, ok := normalizeLLMGatewayProtocol(input.Protocol)
	if !ok {
		return model.LLMGatewayTestResult{}, ErrInvalid
	}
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
	} else if userID != "" {
		if store, ok := a.store.(LLMGatewayConnectionStore); ok {
			connections, err := store.ListLLMGatewayConnections(ctx, userID)
			if err != nil {
				return model.LLMGatewayTestResult{}, err
			}
			for _, connection := range connections {
				if connection.Protocol == protocol {
					baseURL = safeBaseURL(connection.BaseURL)
					break
				}
			}
		}
	}
	if baseURL == "" {
		baseURL = safeBaseURL(a.cfg.LLM.BaseURL)
	}
	if baseURL == "" {
		return model.LLMGatewayTestResult{}, ErrInvalid
	}

	apiKey := strings.TrimSpace(input.APIKey)
	if apiKey == "" && userID != "" {
		if store, ok := a.store.(LLMGatewayConnectionStore); ok {
			connections, err := store.ListLLMGatewayConnections(ctx, userID)
			if err != nil {
				return model.LLMGatewayTestResult{}, err
			}
			for _, connection := range connections {
				if connection.Protocol == protocol && safeBaseURL(connection.BaseURL) == baseURL && len(connection.APIKeyEncrypted) > 0 {
					decrypted, decryptErr := a.decryptLLMGatewayKey(connection.APIKeyEncrypted)
					if decryptErr != nil {
						return model.LLMGatewayTestResult{}, decryptErr
					}
					apiKey = decrypted
					break
				}
			}
		}
	}
	if apiKey == "" && hasExisting && protocol == LLMProtocolOpenAI && len(existing.APIKeyEncrypted) > 0 {
		decrypted, decryptErr := a.decryptLLMGatewayKey(existing.APIKeyEncrypted)
		if decryptErr != nil {
			return model.LLMGatewayTestResult{}, decryptErr
		}
		apiKey = decrypted
	}
	if apiKey == "" && !hasExisting {
		apiKey = strings.TrimSpace(a.cfg.LLM.APIKey)
	}

	return a.probeLLMGatewayProtocol(ctx, protocol, baseURL, apiKey)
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
