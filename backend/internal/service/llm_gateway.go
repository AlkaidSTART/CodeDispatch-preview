package service

import (
	"context"
	"crypto/rand"
	"crypto/sha256"
	"encoding/base64"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"net/http"
	"net/url"
	"sort"
	"strings"
	"time"

	"codedispatch-preview/internal/auth"
	"codedispatch-preview/internal/model"
	"codedispatch-preview/internal/repository"

	"github.com/google/uuid"
)

const (
	LLMProtocolOpenAI    = "openai"
	LLMProtocolAnthropic = "anthropic"
	LLMProtocolGemini    = "gemini"
)

var ErrLLMGatewayUnauthorized = errors.New("invalid llm gateway client key")
var ErrLLMGatewayModelNotRouted = errors.New("llm gateway model not routed")

type LLMGatewayConnectionStore interface {
	ListLLMGatewayConnections(context.Context, string) ([]model.StoredLLMGatewayConnection, error)
	GetLLMGatewayConnection(context.Context, string, string) (model.StoredLLMGatewayConnection, error)
	CreateLLMGatewayConnection(context.Context, model.StoredLLMGatewayConnection) (model.StoredLLMGatewayConnection, error)
	UpdateLLMGatewayConnection(context.Context, model.StoredLLMGatewayConnection) (model.StoredLLMGatewayConnection, error)
	DeleteLLMGatewayConnection(context.Context, string, string) error
}

type LLMGatewayClientKeyStore interface {
	CreateLLMGatewayClientKey(context.Context, model.StoredLLMGatewayClientKey) (model.StoredLLMGatewayClientKey, error)
	ListLLMGatewayClientKeys(context.Context, string) ([]model.StoredLLMGatewayClientKey, error)
	GetActiveLLMGatewayClientKeyByHash(context.Context, string) (model.StoredLLMGatewayClientKey, error)
	RevokeLLMGatewayClientKey(context.Context, string, string) error
	TouchLLMGatewayClientKey(context.Context, string) error
}

func normalizeLLMGatewayProtocol(value string) (string, bool) {
	switch strings.ToLower(strings.TrimSpace(value)) {
	case "", LLMProtocolOpenAI:
		return LLMProtocolOpenAI, true
	case LLMProtocolAnthropic:
		return LLMProtocolAnthropic, true
	case LLMProtocolGemini:
		return LLMProtocolGemini, true
	default:
		return "", false
	}
}

func (a *App) decryptLLMGatewayKey(ciphertext []byte) (string, error) {
	if len(ciphertext) == 0 {
		return "", nil
	}
	key, err := auth.EncryptionKey(a.cfg.Auth.EncryptionKey)
	if err != nil {
		return "", auth.ErrNotConfigured
	}
	plain, err := auth.Decrypt(ciphertext, key)
	if err != nil {
		return "", err
	}
	return strings.TrimSpace(string(plain)), nil
}

func (a *App) ListLLMGatewayConnections(ctx context.Context) ([]model.LLMGatewayConnection, error) {
	userID := strings.TrimSpace(auth.UserID(ctx))
	if userID == "" {
		return nil, auth.ErrInvalidSession
	}
	store, ok := a.store.(LLMGatewayConnectionStore)
	if !ok {
		return nil, errors.New("llm gateway connection store unavailable")
	}
	connections, err := store.ListLLMGatewayConnections(ctx, userID)
	if err != nil {
		return nil, err
	}
	result := make([]model.LLMGatewayConnection, 0, len(connections))
	for _, connection := range connections {
		result = append(result, storedLLMGatewayConnectionToModel(connection))
	}
	return result, nil
}

func (a *App) SaveLLMGatewayConnection(ctx context.Context, connectionID string, input model.LLMGatewayConnectionInput) (model.LLMGatewayConnection, error) {
	userID := strings.TrimSpace(auth.UserID(ctx))
	if userID == "" {
		return model.LLMGatewayConnection{}, auth.ErrInvalidSession
	}
	store, ok := a.store.(LLMGatewayConnectionStore)
	if !ok {
		return model.LLMGatewayConnection{}, errors.New("llm gateway connection store unavailable")
	}

	name := strings.TrimSpace(input.Name)
	protocol, ok := normalizeLLMGatewayProtocol(input.Protocol)
	baseURL := safeBaseURL(input.BaseURL)
	if !ok || name == "" || len(name) > 80 || baseURL == "" {
		return model.LLMGatewayConnection{}, ErrInvalid
	}
	models := normalizeModelNames(input.AvailableModels)
	if len(models) > 200 {
		return model.LLMGatewayConnection{}, ErrInvalid
	}

	var existing model.StoredLLMGatewayConnection
	isUpdate := strings.TrimSpace(connectionID) != ""
	if isUpdate {
		var err error
		existing, err = store.GetLLMGatewayConnection(ctx, userID, strings.TrimSpace(connectionID))
		if err != nil {
			return model.LLMGatewayConnection{}, err
		}
	}

	encryptedKey := existing.APIKeyEncrypted
	keyHint := existing.APIKeyHint
	if input.ClearAPIKey {
		encryptedKey = nil
		keyHint = ""
	} else if plainKey := strings.TrimSpace(input.APIKey); plainKey != "" {
		encKey, err := auth.EncryptionKey(a.cfg.Auth.EncryptionKey)
		if err != nil {
			return model.LLMGatewayConnection{}, auth.ErrNotConfigured
		}
		ciphertext, err := auth.Encrypt([]byte(plainKey), encKey)
		if err != nil {
			return model.LLMGatewayConnection{}, err
		}
		encryptedKey = ciphertext
		keyHint = maskAPIKey(plainKey)
	}

	connection := model.StoredLLMGatewayConnection{
		ID:              existing.ID,
		UserID:          userID,
		Name:            name,
		Protocol:        protocol,
		BaseURL:         baseURL,
		APIKeyEncrypted: encryptedKey,
		APIKeyHint:      keyHint,
		AvailableModels: models,
	}
	var saved model.StoredLLMGatewayConnection
	var err error
	if isUpdate {
		saved, err = store.UpdateLLMGatewayConnection(ctx, connection)
	} else {
		connection.ID = uuid.NewString()
		saved, err = store.CreateLLMGatewayConnection(ctx, connection)
	}
	if err != nil {
		return model.LLMGatewayConnection{}, err
	}
	return storedLLMGatewayConnectionToModel(saved), nil
}

func (a *App) DeleteLLMGatewayConnection(ctx context.Context, connectionID string) error {
	userID := strings.TrimSpace(auth.UserID(ctx))
	if userID == "" {
		return auth.ErrInvalidSession
	}
	store, ok := a.store.(LLMGatewayConnectionStore)
	if !ok {
		return errors.New("llm gateway connection store unavailable")
	}
	return store.DeleteLLMGatewayConnection(ctx, userID, strings.TrimSpace(connectionID))
}

func storedLLMGatewayConnectionToModel(connection model.StoredLLMGatewayConnection) model.LLMGatewayConnection {
	models := connection.AvailableModels
	if models == nil {
		models = []string{}
	}
	createdAt := connection.CreatedAt
	updatedAt := connection.UpdatedAt
	return model.LLMGatewayConnection{
		ID:              connection.ID,
		Name:            connection.Name,
		Protocol:        connection.Protocol,
		BaseURL:         safeBaseURL(connection.BaseURL),
		HasAPIKey:       len(connection.APIKeyEncrypted) > 0,
		APIKeyHint:      connection.APIKeyHint,
		AvailableModels: models,
		CreatedAt:       &createdAt,
		UpdatedAt:       &updatedAt,
	}
}

func (a *App) CreateLLMGatewayClientKey(ctx context.Context, name string) (model.LLMGatewayClientKeyCreated, error) {
	userID := strings.TrimSpace(auth.UserID(ctx))
	if userID == "" {
		return model.LLMGatewayClientKeyCreated{}, auth.ErrInvalidSession
	}
	name = strings.TrimSpace(name)
	if name == "" || len(name) > 80 {
		return model.LLMGatewayClientKeyCreated{}, ErrInvalid
	}
	store, ok := a.store.(LLMGatewayClientKeyStore)
	if !ok {
		return model.LLMGatewayClientKeyCreated{}, errors.New("llm gateway client key store unavailable")
	}

	raw := make([]byte, 32)
	if _, err := rand.Read(raw); err != nil {
		return model.LLMGatewayClientKeyCreated{}, err
	}
	plainKey := "cdgw_" + base64.RawURLEncoding.EncodeToString(raw)
	sum := sha256.Sum256([]byte(plainKey))
	stored, err := store.CreateLLMGatewayClientKey(ctx, model.StoredLLMGatewayClientKey{
		ID:        uuid.NewString(),
		UserID:    userID,
		Name:      name,
		KeyHash:   hex.EncodeToString(sum[:]),
		KeyPrefix: plainKey[:12] + "...",
	})
	if err != nil {
		return model.LLMGatewayClientKeyCreated{}, err
	}
	return model.LLMGatewayClientKeyCreated{
		LLMGatewayClientKey: storedLLMGatewayClientKeyToModel(stored),
		Key:                 plainKey,
	}, nil
}

func (a *App) ListLLMGatewayClientKeys(ctx context.Context) ([]model.LLMGatewayClientKey, error) {
	userID := strings.TrimSpace(auth.UserID(ctx))
	if userID == "" {
		return nil, auth.ErrInvalidSession
	}
	store, ok := a.store.(LLMGatewayClientKeyStore)
	if !ok {
		return nil, errors.New("llm gateway client key store unavailable")
	}
	keys, err := store.ListLLMGatewayClientKeys(ctx, userID)
	if err != nil {
		return nil, err
	}
	result := make([]model.LLMGatewayClientKey, 0, len(keys))
	for _, key := range keys {
		result = append(result, storedLLMGatewayClientKeyToModel(key))
	}
	return result, nil
}

func (a *App) RevokeLLMGatewayClientKey(ctx context.Context, keyID string) error {
	userID := strings.TrimSpace(auth.UserID(ctx))
	if userID == "" {
		return auth.ErrInvalidSession
	}
	store, ok := a.store.(LLMGatewayClientKeyStore)
	if !ok {
		return errors.New("llm gateway client key store unavailable")
	}
	return store.RevokeLLMGatewayClientKey(ctx, userID, strings.TrimSpace(keyID))
}

func (a *App) AuthenticateLLMGatewayClientKey(ctx context.Context, plainKey string) (string, error) {
	plainKey = strings.TrimSpace(plainKey)
	if plainKey == "" {
		return "", ErrLLMGatewayUnauthorized
	}
	store, ok := a.store.(LLMGatewayClientKeyStore)
	if !ok {
		return "", errors.New("llm gateway client key store unavailable")
	}
	sum := sha256.Sum256([]byte(plainKey))
	key, err := store.GetActiveLLMGatewayClientKeyByHash(ctx, hex.EncodeToString(sum[:]))
	if errors.Is(err, repository.ErrNotFound) {
		return "", ErrLLMGatewayUnauthorized
	}
	if err != nil {
		return "", err
	}
	_ = store.TouchLLMGatewayClientKey(ctx, key.ID)
	return key.UserID, nil
}

func storedLLMGatewayClientKeyToModel(key model.StoredLLMGatewayClientKey) model.LLMGatewayClientKey {
	return model.LLMGatewayClientKey{
		ID:         key.ID,
		Name:       key.Name,
		KeyPrefix:  key.KeyPrefix,
		CreatedAt:  key.CreatedAt,
		RevokedAt:  key.RevokedAt,
		LastUsedAt: key.LastUsedAt,
	}
}

func (a *App) ListLLMGatewayModels(ctx context.Context, userID string) ([]model.LLMGatewayModel, error) {
	connections, err := a.gatewayConnections(ctx, userID)
	if err != nil {
		return nil, err
	}
	seen := map[string]bool{}
	result := make([]model.LLMGatewayModel, 0)
	for _, connection := range connections {
		for _, modelName := range connection.AvailableModels {
			modelName = strings.TrimSpace(modelName)
			if modelName == "" || seen[modelName] {
				continue
			}
			seen[modelName] = true
			result = append(result, model.LLMGatewayModel{
				ID:           modelName,
				ConnectionID: connection.ID,
				Connection:   connection.Name,
				Protocol:     connection.Protocol,
			})
		}
	}
	sort.Slice(result, func(i, j int) bool { return result[i].ID < result[j].ID })
	return result, nil
}

func (a *App) gatewayConnections(ctx context.Context, userID string) ([]model.StoredLLMGatewayConnection, error) {
	if strings.TrimSpace(userID) == "" {
		return nil, auth.ErrInvalidSession
	}
	if store, ok := a.store.(LLMGatewayConnectionStore); ok {
		connections, err := store.ListLLMGatewayConnections(ctx, userID)
		if err != nil {
			return nil, err
		}
		if len(connections) > 0 {
			return connections, nil
		}
	}
	legacy, err := a.GetLLMGatewayConfig(ctx)
	if err != nil || legacy.Source == "none" {
		return nil, ErrInvalid
	}
	connection := model.StoredLLMGatewayConnection{
		ID:              "legacy",
		UserID:          userID,
		Name:            "默认 OpenAI 网关",
		Protocol:        LLMProtocolOpenAI,
		BaseURL:         legacy.BaseURL,
		AvailableModels: legacy.AvailableModels,
	}
	if legacy.Source == "user" {
		if store, ok := a.store.(LLMGatewayStore); ok {
			if stored, getErr := store.GetLLMGatewayConfig(ctx, userID); getErr == nil {
				connection.APIKeyEncrypted = stored.APIKeyEncrypted
			}
		}
	} else if legacy.Source == "env" {
		connection.APIKeyEncrypted = nil
	}
	return []model.StoredLLMGatewayConnection{connection}, nil
}

func (a *App) probeLLMGatewayProtocol(ctx context.Context, protocol, baseURL, apiKey string) (model.LLMGatewayTestResult, error) {
	endpoint := llmGatewayProtocolEndpoint(baseURL, protocol, "models", "")
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, endpoint, nil)
	if err != nil {
		return model.LLMGatewayTestResult{}, ErrInvalid
	}
	req.Header.Set("Accept", "application/json")
	setLLMGatewayAuthHeaders(req, protocol, apiKey)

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
		return model.LLMGatewayTestResult{OK: false, LatencyMS: latency, Models: []string{}, Message: "读取网关响应失败"}, nil
	}
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		return model.LLMGatewayTestResult{OK: false, LatencyMS: latency, Models: []string{}, Message: fmt.Sprintf("网关鉴权失败（HTTP %d），请检查 API Key", resp.StatusCode)}, nil
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return model.LLMGatewayTestResult{OK: false, LatencyMS: latency, Models: []string{}, Message: fmt.Sprintf("网关返回异常状态（HTTP %d）", resp.StatusCode)}, nil
	}

	models, parseErr := parseLLMGatewayModels(protocol, body)
	if parseErr != nil {
		return model.LLMGatewayTestResult{OK: false, LatencyMS: latency, Models: []string{}, Message: "网关响应不是当前协议支持的模型列表格式"}, nil
	}
	models = normalizeModelNames(models)
	sort.Strings(models)
	message := fmt.Sprintf("连接成功，发现 %d 个可用模型", len(models))
	if len(models) == 0 {
		message = "连接成功，但网关未返回可用模型列表"
	}
	return model.LLMGatewayTestResult{OK: true, LatencyMS: latency, Models: models, Message: message}, nil
}

func parseLLMGatewayModels(protocol string, body []byte) ([]string, error) {
	switch protocol {
	case LLMProtocolAnthropic:
		var parsed struct {
			Data []struct {
				ID string `json:"id"`
			} `json:"data"`
		}
		if err := json.Unmarshal(body, &parsed); err != nil {
			return nil, err
		}
		result := make([]string, 0, len(parsed.Data))
		for _, item := range parsed.Data {
			result = append(result, item.ID)
		}
		return result, nil
	case LLMProtocolGemini:
		var parsed struct {
			Models []struct {
				Name string `json:"name"`
			} `json:"models"`
		}
		if err := json.Unmarshal(body, &parsed); err != nil {
			return nil, err
		}
		result := make([]string, 0, len(parsed.Models))
		for _, item := range parsed.Models {
			result = append(result, strings.TrimPrefix(strings.TrimSpace(item.Name), "models/"))
		}
		return result, nil
	default:
		var parsed struct {
			Data []struct {
				ID string `json:"id"`
			} `json:"data"`
		}
		if err := json.Unmarshal(body, &parsed); err != nil {
			return nil, err
		}
		result := make([]string, 0, len(parsed.Data))
		for _, item := range parsed.Data {
			result = append(result, item.ID)
		}
		return result, nil
	}
}

func (a *App) GenerateLLMGateway(ctx context.Context, userID string, input model.LLMGatewayChatInput) (model.LLMGatewayChatOutput, error) {
	input.Model = strings.TrimSpace(input.Model)
	input.Messages = normalizeLLMGatewayMessages(input.Messages)
	if input.Model == "" || len(input.Messages) == 0 {
		return model.LLMGatewayChatOutput{}, &model.LLMGatewayError{Status: http.StatusBadRequest, Code: "invalid_request", Message: "model 和 messages 为必填项"}
	}
	if input.MaxTokens < 0 || input.MaxTokens > 200000 {
		return model.LLMGatewayChatOutput{}, &model.LLMGatewayError{Status: http.StatusBadRequest, Code: "invalid_request", Message: "max_tokens 超出允许范围"}
	}
	if input.Temperature != nil && (*input.Temperature < 0 || *input.Temperature > 2) {
		return model.LLMGatewayChatOutput{}, &model.LLMGatewayError{Status: http.StatusBadRequest, Code: "invalid_request", Message: "temperature 必须在 0 到 2 之间"}
	}

	connections, err := a.gatewayConnections(ctx, userID)
	if err != nil {
		return model.LLMGatewayChatOutput{}, err
	}
	connection, err := selectLLMGatewayConnection(connections, input.Model)
	if err != nil {
		return model.LLMGatewayChatOutput{}, err
	}
	apiKey, err := a.apiKeyForConnection(connection)
	if err != nil {
		return model.LLMGatewayChatOutput{}, err
	}
	return a.callLLMGatewayUpstream(ctx, connection, apiKey, input)
}

func normalizeLLMGatewayMessages(messages []model.LLMGatewayMessage) []model.LLMGatewayMessage {
	result := make([]model.LLMGatewayMessage, 0, len(messages))
	for _, message := range messages {
		role := strings.ToLower(strings.TrimSpace(message.Role))
		content := strings.TrimSpace(message.Content)
		if role != "system" && role != "user" && role != "assistant" {
			continue
		}
		if content == "" {
			continue
		}
		result = append(result, model.LLMGatewayMessage{Role: role, Content: content})
	}
	return result
}

func selectLLMGatewayConnection(connections []model.StoredLLMGatewayConnection, modelName string) (model.StoredLLMGatewayConnection, error) {
	matches := make([]model.StoredLLMGatewayConnection, 0, 1)
	for _, connection := range connections {
		for _, configuredModel := range connection.AvailableModels {
			if strings.TrimSpace(configuredModel) == modelName {
				matches = append(matches, connection)
				break
			}
		}
	}
	if len(matches) == 1 {
		return matches[0], nil
	}
	if len(matches) > 1 {
		return model.StoredLLMGatewayConnection{}, &model.LLMGatewayError{Status: http.StatusConflict, Code: "model_ambiguous", Message: fmt.Sprintf("模型 %s 同时存在于多个网关连接，无法自动路由", modelName)}
	}
	if len(connections) == 1 {
		return connections[0], nil
	}
	return model.StoredLLMGatewayConnection{}, &model.LLMGatewayError{Status: http.StatusBadRequest, Code: "model_not_routed", Message: fmt.Sprintf("模型 %s 未配置到任何网关连接", modelName)}
}

func (a *App) apiKeyForConnection(connection model.StoredLLMGatewayConnection) (string, error) {
	if len(connection.APIKeyEncrypted) > 0 {
		return a.decryptLLMGatewayKey(connection.APIKeyEncrypted)
	}
	if connection.ID == "legacy" || connection.ID == "env" {
		return strings.TrimSpace(a.cfg.LLM.APIKey), nil
	}
	return "", nil
}

func setLLMGatewayAuthHeaders(req *http.Request, protocol, apiKey string) {
	if strings.TrimSpace(apiKey) == "" {
		return
	}
	switch protocol {
	case LLMProtocolAnthropic:
		req.Header.Set("x-api-key", apiKey)
		req.Header.Set("anthropic-version", "2023-06-01")
	case LLMProtocolGemini:
		req.Header.Set("x-goog-api-key", apiKey)
	default:
		req.Header.Set("Authorization", "Bearer "+apiKey)
	}
}

func llmGatewayProtocolEndpoint(baseURL, protocol, operation, modelName string) string {
	base := strings.TrimRight(strings.TrimSpace(baseURL), "/")
	switch protocol {
	case LLMProtocolAnthropic:
		base = strings.TrimSuffix(base, "/messages")
		base = strings.TrimSuffix(base, "/models")
		if !strings.HasSuffix(base, "/v1") {
			base += "/v1"
		}
		if operation == "models" {
			return base + "/models"
		}
		return base + "/messages"
	case LLMProtocolGemini:
		base = strings.TrimSuffix(base, "/models")
		if !strings.HasSuffix(base, "/v1beta") && !strings.HasSuffix(base, "/v1") {
			base += "/v1beta"
		}
		if operation == "models" {
			return base + "/models"
		}
		return base + "/models/" + url.PathEscape(modelName) + ":generateContent"
	default:
		base = strings.TrimSuffix(base, "/chat/completions")
		base = strings.TrimSuffix(base, "/models")
		if operation == "models" {
			return base + "/models"
		}
		return base + "/chat/completions"
	}
}

func (a *App) callLLMGatewayUpstream(ctx context.Context, connection model.StoredLLMGatewayConnection, apiKey string, input model.LLMGatewayChatInput) (model.LLMGatewayChatOutput, error) {
	var payload any
	switch connection.Protocol {
	case LLMProtocolAnthropic:
		payload = buildAnthropicGatewayPayload(input)
	case LLMProtocolGemini:
		payload = buildGeminiGatewayPayload(input)
	default:
		payload = buildOpenAIGatewayPayload(input)
	}
	body, err := json.Marshal(payload)
	if err != nil {
		return model.LLMGatewayChatOutput{}, err
	}
	endpoint := llmGatewayProtocolEndpoint(connection.BaseURL, connection.Protocol, "chat", input.Model)
	req, err := http.NewRequestWithContext(ctx, http.MethodPost, endpoint, strings.NewReader(string(body)))
	if err != nil {
		return model.LLMGatewayChatOutput{}, &model.LLMGatewayError{Status: http.StatusInternalServerError, Code: "gateway_error", Message: "无法构建上游请求"}
	}
	req.Header.Set("Content-Type", "application/json")
	req.Header.Set("Accept", "application/json")
	setLLMGatewayAuthHeaders(req, connection.Protocol, apiKey)

	resp, err := a.llmHTTPClient().Do(req)
	if err != nil {
		return model.LLMGatewayChatOutput{}, &model.LLMGatewayError{Status: http.StatusBadGateway, Code: "upstream_unavailable", Message: "无法连接上游模型网关"}
	}
	defer resp.Body.Close()
	responseBody, err := io.ReadAll(io.LimitReader(resp.Body, 8<<20))
	if err != nil {
		return model.LLMGatewayChatOutput{}, &model.LLMGatewayError{Status: http.StatusBadGateway, Code: "upstream_error", Message: "读取上游模型响应失败"}
	}
	if resp.StatusCode < 200 || resp.StatusCode >= 300 {
		return model.LLMGatewayChatOutput{}, &model.LLMGatewayError{
			Status:  resp.StatusCode,
			Code:    "upstream_error",
			Message: upstreamErrorMessage(responseBody, resp.StatusCode),
		}
	}

	var output model.LLMGatewayChatOutput
	switch connection.Protocol {
	case LLMProtocolAnthropic:
		output, err = parseAnthropicGatewayResponse(responseBody)
	case LLMProtocolGemini:
		output, err = parseGeminiGatewayResponse(responseBody)
	default:
		output, err = parseOpenAIGatewayResponse(responseBody)
	}
	if err != nil {
		return model.LLMGatewayChatOutput{}, &model.LLMGatewayError{Status: http.StatusBadGateway, Code: "upstream_invalid_response", Message: "上游模型响应格式无效"}
	}
	if strings.TrimSpace(output.ID) == "" {
		output.ID = "msg_" + uuid.NewString()
	}
	output.Model = input.Model
	if strings.TrimSpace(output.Text) == "" {
		return model.LLMGatewayChatOutput{}, &model.LLMGatewayError{Status: http.StatusBadGateway, Code: "upstream_empty_response", Message: "上游模型未返回文本内容"}
	}
	return output, nil
}

func upstreamErrorMessage(body []byte, status int) string {
	var parsed struct {
		Error struct {
			Message string `json:"message"`
		} `json:"error"`
		Message string `json:"message"`
	}
	if json.Unmarshal(body, &parsed) == nil {
		if parsed.Error.Message != "" {
			return parsed.Error.Message
		}
		if parsed.Message != "" {
			return parsed.Message
		}
	}
	return fmt.Sprintf("上游模型网关返回 HTTP %d", status)
}

func buildOpenAIGatewayPayload(input model.LLMGatewayChatInput) map[string]any {
	messages := make([]map[string]string, 0, len(input.Messages))
	for _, message := range input.Messages {
		messages = append(messages, map[string]string{"role": message.Role, "content": message.Content})
	}
	payload := map[string]any{"model": input.Model, "messages": messages, "stream": false}
	if input.Temperature != nil {
		payload["temperature"] = *input.Temperature
	}
	if input.MaxTokens > 0 {
		payload["max_tokens"] = input.MaxTokens
	}
	return payload
}

func buildAnthropicGatewayPayload(input model.LLMGatewayChatInput) map[string]any {
	systemParts := make([]string, 0)
	messages := make([]map[string]string, 0, len(input.Messages))
	for _, message := range input.Messages {
		if message.Role == "system" {
			systemParts = append(systemParts, message.Content)
			continue
		}
		messages = append(messages, map[string]string{"role": message.Role, "content": message.Content})
	}
	maxTokens := input.MaxTokens
	if maxTokens <= 0 {
		maxTokens = 1024
	}
	payload := map[string]any{"model": input.Model, "messages": messages, "max_tokens": maxTokens, "stream": false}
	if len(systemParts) > 0 {
		payload["system"] = strings.Join(systemParts, "\n\n")
	}
	if input.Temperature != nil {
		payload["temperature"] = *input.Temperature
	}
	return payload
}

func buildGeminiGatewayPayload(input model.LLMGatewayChatInput) map[string]any {
	systemParts := make([]string, 0)
	contents := make([]map[string]any, 0, len(input.Messages))
	for _, message := range input.Messages {
		if message.Role == "system" {
			systemParts = append(systemParts, message.Content)
			continue
		}
		role := "user"
		if message.Role == "assistant" {
			role = "model"
		}
		contents = append(contents, map[string]any{"role": role, "parts": []map[string]string{{"text": message.Content}}})
	}
	payload := map[string]any{"contents": contents}
	if len(systemParts) > 0 {
		payload["systemInstruction"] = map[string]any{"parts": []map[string]string{{"text": strings.Join(systemParts, "\n\n")}}}
	}
	generationConfig := map[string]any{}
	if input.Temperature != nil {
		generationConfig["temperature"] = *input.Temperature
	}
	if input.MaxTokens > 0 {
		generationConfig["maxOutputTokens"] = input.MaxTokens
	}
	if len(generationConfig) > 0 {
		payload["generationConfig"] = generationConfig
	}
	return payload
}

func parseOpenAIGatewayResponse(body []byte) (model.LLMGatewayChatOutput, error) {
	var parsed struct {
		ID      string `json:"id"`
		Choices []struct {
			Message struct {
				Content json.RawMessage `json:"content"`
			} `json:"message"`
			FinishReason string `json:"finish_reason"`
		} `json:"choices"`
		Usage struct {
			PromptTokens     int `json:"prompt_tokens"`
			CompletionTokens int `json:"completion_tokens"`
		} `json:"usage"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil || len(parsed.Choices) == 0 {
		return model.LLMGatewayChatOutput{}, errors.New("invalid openai response")
	}
	text, err := extractTextBlocks(parsed.Choices[0].Message.Content)
	if err != nil {
		return model.LLMGatewayChatOutput{}, err
	}
	return model.LLMGatewayChatOutput{
		ID:           parsed.ID,
		Text:         text,
		FinishReason: parsed.Choices[0].FinishReason,
		InputTokens:  parsed.Usage.PromptTokens,
		OutputTokens: parsed.Usage.CompletionTokens,
	}, nil
}

func parseAnthropicGatewayResponse(body []byte) (model.LLMGatewayChatOutput, error) {
	var parsed struct {
		ID      string `json:"id"`
		Content []struct {
			Type string `json:"type"`
			Text string `json:"text"`
		} `json:"content"`
		StopReason string `json:"stop_reason"`
		Usage      struct {
			InputTokens  int `json:"input_tokens"`
			OutputTokens int `json:"output_tokens"`
		} `json:"usage"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil {
		return model.LLMGatewayChatOutput{}, err
	}
	parts := make([]string, 0, len(parsed.Content))
	for _, block := range parsed.Content {
		if block.Type == "text" && block.Text != "" {
			parts = append(parts, block.Text)
		}
	}
	return model.LLMGatewayChatOutput{
		ID:           parsed.ID,
		Text:         strings.Join(parts, ""),
		FinishReason: parsed.StopReason,
		InputTokens:  parsed.Usage.InputTokens,
		OutputTokens: parsed.Usage.OutputTokens,
	}, nil
}

func parseGeminiGatewayResponse(body []byte) (model.LLMGatewayChatOutput, error) {
	var parsed struct {
		Candidates []struct {
			Content struct {
				Parts []struct {
					Text string `json:"text"`
				} `json:"parts"`
			} `json:"content"`
			FinishReason string `json:"finishReason"`
		} `json:"candidates"`
		UsageMetadata struct {
			PromptTokenCount     int `json:"promptTokenCount"`
			CandidatesTokenCount int `json:"candidatesTokenCount"`
		} `json:"usageMetadata"`
	}
	if err := json.Unmarshal(body, &parsed); err != nil || len(parsed.Candidates) == 0 {
		return model.LLMGatewayChatOutput{}, errors.New("invalid gemini response")
	}
	parts := make([]string, 0, len(parsed.Candidates[0].Content.Parts))
	for _, part := range parsed.Candidates[0].Content.Parts {
		if part.Text != "" {
			parts = append(parts, part.Text)
		}
	}
	return model.LLMGatewayChatOutput{
		Text:         strings.Join(parts, ""),
		FinishReason: parsed.Candidates[0].FinishReason,
		InputTokens:  parsed.UsageMetadata.PromptTokenCount,
		OutputTokens: parsed.UsageMetadata.CandidatesTokenCount,
	}, nil
}

func extractTextBlocks(raw json.RawMessage) (string, error) {
	if len(raw) == 0 || string(raw) == "null" {
		return "", nil
	}
	var text string
	if err := json.Unmarshal(raw, &text); err == nil {
		return text, nil
	}
	var blocks []struct {
		Type string `json:"type"`
		Text string `json:"text"`
	}
	if err := json.Unmarshal(raw, &blocks); err != nil {
		return "", err
	}
	parts := make([]string, 0, len(blocks))
	for _, block := range blocks {
		if (block.Type == "" || block.Type == "text" || block.Type == "output_text") && block.Text != "" {
			parts = append(parts, block.Text)
		}
	}
	return strings.Join(parts, ""), nil
}
