package handler

import (
	"encoding/json"
	"errors"
	"net/http"
	"strings"
	"time"

	"codedispatch-preview/internal/auth"
	"codedispatch-preview/internal/middleware"
	"codedispatch-preview/internal/model"
	"codedispatch-preview/internal/repository"
	"codedispatch-preview/internal/service"
	"codedispatch-preview/pkg/response"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"
)

type LLMGatewayHandler struct{ app *service.App }

func NewLLMGatewayHandler(app *service.App) *LLMGatewayHandler {
	return &LLMGatewayHandler{app: app}
}

func (h *LLMGatewayHandler) ListConnections(c *gin.Context) {
	items, err := h.app.ListLLMGatewayConnections(c.Request.Context())
	if err != nil {
		h.writeDashboardError(c, "读取模型网关连接失败", err)
		return
	}
	response.OK(c, gin.H{"items": items})
}

func (h *LLMGatewayHandler) SaveConnection(c *gin.Context) {
	var input model.LLMGatewayConnectionInput
	if err := c.ShouldBindJSON(&input); err != nil {
		response.BadRequest(c, "请求参数格式无效")
		return
	}
	connection, err := h.app.SaveLLMGatewayConnection(c.Request.Context(), c.Param("connectionId"), input)
	if err != nil {
		h.writeDashboardError(c, "保存模型网关连接失败", err)
		return
	}
	if strings.TrimSpace(c.Param("connectionId")) == "" {
		response.Created(c, connection)
		return
	}
	response.OK(c, connection)
}

func (h *LLMGatewayHandler) DeleteConnection(c *gin.Context) {
	if err := h.app.DeleteLLMGatewayConnection(c.Request.Context(), c.Param("connectionId")); err != nil {
		h.writeDashboardError(c, "删除模型网关连接失败", err)
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *LLMGatewayHandler) ListClientKeys(c *gin.Context) {
	items, err := h.app.ListLLMGatewayClientKeys(c.Request.Context())
	if err != nil {
		h.writeDashboardError(c, "读取客户端 API Key 失败", err)
		return
	}
	response.OK(c, gin.H{"items": items})
}

func (h *LLMGatewayHandler) CreateClientKey(c *gin.Context) {
	var input struct {
		Name string `json:"name"`
	}
	if err := c.ShouldBindJSON(&input); err != nil {
		response.BadRequest(c, "请求参数格式无效")
		return
	}
	key, err := h.app.CreateLLMGatewayClientKey(c.Request.Context(), input.Name)
	if err != nil {
		h.writeDashboardError(c, "创建客户端 API Key 失败", err)
		return
	}
	response.Created(c, key)
}

func (h *LLMGatewayHandler) RevokeClientKey(c *gin.Context) {
	if err := h.app.RevokeLLMGatewayClientKey(c.Request.Context(), c.Param("keyId")); err != nil {
		h.writeDashboardError(c, "撤销客户端 API Key 失败", err)
		return
	}
	c.Status(http.StatusNoContent)
}

func (h *LLMGatewayHandler) Models(c *gin.Context) {
	userID, _ := c.Get(middleware.UserIDKey)
	models, err := h.app.ListLLMGatewayModels(c.Request.Context(), userID.(string))
	if err != nil {
		writeLLMGatewayError(c, service.LLMProtocolOpenAI, err)
		return
	}
	if strings.TrimSpace(c.GetHeader("x-api-key")) != "" {
		data := make([]gin.H, 0, len(models))
		for _, item := range models {
			data = append(data, gin.H{
				"type":         "model",
				"id":           item.ID,
				"display_name": item.ID,
				"created_at":   time.Now().UTC().Format(time.RFC3339),
			})
		}
		firstID, lastID := "", ""
		if len(models) > 0 {
			firstID, lastID = models[0].ID, models[len(models)-1].ID
		}
		c.JSON(http.StatusOK, gin.H{"data": data, "has_more": false, "first_id": firstID, "last_id": lastID})
		return
	}
	data := make([]gin.H, 0, len(models))
	for _, item := range models {
		data = append(data, gin.H{"id": item.ID, "object": "model", "created": time.Now().Unix(), "owned_by": item.Protocol})
	}
	c.JSON(http.StatusOK, gin.H{"object": "list", "data": data})
}

func (h *LLMGatewayHandler) ChatCompletions(c *gin.Context) {
	input, err := parseOpenAIChatRequest(c)
	if err != nil {
		writeLLMGatewayError(c, service.LLMProtocolOpenAI, err)
		return
	}
	output, err := h.app.GenerateLLMGateway(c.Request.Context(), authenticatedUserID(c), input)
	if err != nil {
		writeLLMGatewayError(c, service.LLMProtocolOpenAI, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"id":      output.ID,
		"object":  "chat.completion",
		"created": time.Now().Unix(),
		"model":   output.Model,
		"choices": []gin.H{{
			"index":         0,
			"message":       gin.H{"role": "assistant", "content": output.Text},
			"finish_reason": normalizeOpenAIFinishReason(output.FinishReason),
		}},
		"usage": gin.H{
			"prompt_tokens":     output.InputTokens,
			"completion_tokens": output.OutputTokens,
			"total_tokens":      output.InputTokens + output.OutputTokens,
		},
	})
}

func (h *LLMGatewayHandler) Messages(c *gin.Context) {
	input, err := parseAnthropicMessagesRequest(c)
	if err != nil {
		writeLLMGatewayError(c, service.LLMProtocolAnthropic, err)
		return
	}
	output, err := h.app.GenerateLLMGateway(c.Request.Context(), authenticatedUserID(c), input)
	if err != nil {
		writeLLMGatewayError(c, service.LLMProtocolAnthropic, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"id":            output.ID,
		"type":          "message",
		"role":          "assistant",
		"model":         output.Model,
		"content":       []gin.H{{"type": "text", "text": output.Text}},
		"stop_reason":   normalizeAnthropicStopReason(output.FinishReason),
		"stop_sequence": nil,
		"usage":         gin.H{"input_tokens": output.InputTokens, "output_tokens": output.OutputTokens},
	})
}

func (h *LLMGatewayHandler) GeminiModels(c *gin.Context) {
	userID, _ := c.Get(middleware.UserIDKey)
	models, err := h.app.ListLLMGatewayModels(c.Request.Context(), userID.(string))
	if err != nil {
		writeLLMGatewayError(c, service.LLMProtocolGemini, err)
		return
	}
	data := make([]gin.H, 0, len(models))
	for _, item := range models {
		data = append(data, gin.H{
			"name":                       "models/" + item.ID,
			"displayName":                item.ID,
			"supportedGenerationMethods": []string{"generateContent"},
		})
	}
	c.JSON(http.StatusOK, gin.H{"models": data})
}

func (h *LLMGatewayHandler) GeminiGenerate(c *gin.Context) {
	modelName, operation, err := parseGeminiModelAction(c.Param("modelAction"))
	if err != nil {
		writeLLMGatewayError(c, service.LLMProtocolGemini, err)
		return
	}
	if operation != "generateContent" {
		writeLLMGatewayError(c, service.LLMProtocolGemini, &model.LLMGatewayError{Status: http.StatusBadRequest, Code: "unsupported_operation", Message: "当前 MVP 仅支持非流式 generateContent"})
		return
	}
	input, err := parseGeminiGenerateRequest(c, modelName)
	if err != nil {
		writeLLMGatewayError(c, service.LLMProtocolGemini, err)
		return
	}
	output, err := h.app.GenerateLLMGateway(c.Request.Context(), authenticatedUserID(c), input)
	if err != nil {
		writeLLMGatewayError(c, service.LLMProtocolGemini, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{
		"candidates": []gin.H{{
			"content":      gin.H{"role": "model", "parts": []gin.H{{"text": output.Text}}},
			"finishReason": normalizeGeminiFinishReason(output.FinishReason),
			"index":        0,
		}},
		"usageMetadata": gin.H{
			"promptTokenCount":     output.InputTokens,
			"candidatesTokenCount": output.OutputTokens,
			"totalTokenCount":      output.InputTokens + output.OutputTokens,
		},
		"modelVersion": output.Model,
	})
}

func (h *LLMGatewayHandler) writeDashboardError(c *gin.Context, fallback string, err error) {
	switch {
	case errors.Is(err, auth.ErrInvalidSession):
		response.Error(c, http.StatusUnauthorized, http.StatusUnauthorized, "请先登录")
	case errors.Is(err, auth.ErrNotConfigured):
		response.Error(c, http.StatusServiceUnavailable, http.StatusServiceUnavailable, "服务端未配置 TOKEN_ENCRYPTION_KEY，无法加密保存 API Key")
	case errors.Is(err, service.ErrInvalid):
		response.BadRequest(c, "模型网关参数无效")
	case errors.Is(err, service.ErrNotFound):
		response.Error(c, http.StatusNotFound, http.StatusNotFound, "模型网关资源不存在")
	case errors.Is(err, service.ErrConflict):
		response.Error(c, http.StatusConflict, http.StatusConflict, "模型网关资源冲突")
	default:
		response.InternalError(c, fallback)
	}
}

func authenticatedUserID(c *gin.Context) string {
	value, _ := c.Get(middleware.UserIDKey)
	userID, _ := value.(string)
	return userID
}

func parseOpenAIChatRequest(c *gin.Context) (model.LLMGatewayChatInput, error) {
	var req struct {
		Model    string `json:"model"`
		Messages []struct {
			Role    string          `json:"role"`
			Content json.RawMessage `json:"content"`
		} `json:"messages"`
		Temperature         *float64        `json:"temperature"`
		MaxTokens           int             `json:"max_tokens"`
		MaxCompletionTokens int             `json:"max_completion_tokens"`
		Stream              bool            `json:"stream"`
		Tools               json.RawMessage `json:"tools"`
		Functions           json.RawMessage `json:"functions"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		return model.LLMGatewayChatInput{}, badGatewayRequest("请求 JSON 格式无效")
	}
	if req.Stream {
		return model.LLMGatewayChatInput{}, unsupportedGatewayRequest("当前 MVP 不支持 stream=true")
	}
	if hasJSONValue(req.Tools) || hasJSONValue(req.Functions) {
		return model.LLMGatewayChatInput{}, unsupportedGatewayRequest("当前 MVP 不支持 tools/function calling")
	}
	messages := make([]model.LLMGatewayMessage, 0, len(req.Messages))
	for _, item := range req.Messages {
		content, err := parseTextContent(item.Content)
		if err != nil {
			return model.LLMGatewayChatInput{}, err
		}
		messages = append(messages, model.LLMGatewayMessage{Role: item.Role, Content: content})
	}
	maxTokens := req.MaxTokens
	if maxTokens == 0 {
		maxTokens = req.MaxCompletionTokens
	}
	return model.LLMGatewayChatInput{Model: req.Model, Messages: messages, Temperature: req.Temperature, MaxTokens: maxTokens}, nil
}

func parseAnthropicMessagesRequest(c *gin.Context) (model.LLMGatewayChatInput, error) {
	var req struct {
		Model    string          `json:"model"`
		System   json.RawMessage `json:"system"`
		Messages []struct {
			Role    string          `json:"role"`
			Content json.RawMessage `json:"content"`
		} `json:"messages"`
		Temperature *float64        `json:"temperature"`
		MaxTokens   int             `json:"max_tokens"`
		Stream      bool            `json:"stream"`
		Tools       json.RawMessage `json:"tools"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		return model.LLMGatewayChatInput{}, badGatewayRequest("请求 JSON 格式无效")
	}
	if req.Stream {
		return model.LLMGatewayChatInput{}, unsupportedGatewayRequest("当前 MVP 不支持 stream=true")
	}
	if hasJSONValue(req.Tools) {
		return model.LLMGatewayChatInput{}, unsupportedGatewayRequest("当前 MVP 不支持 tools")
	}
	messages := make([]model.LLMGatewayMessage, 0, len(req.Messages)+1)
	if hasJSONValue(req.System) {
		system, err := parseTextContent(req.System)
		if err != nil {
			return model.LLMGatewayChatInput{}, err
		}
		if system != "" {
			messages = append(messages, model.LLMGatewayMessage{Role: "system", Content: system})
		}
	}
	for _, item := range req.Messages {
		content, err := parseTextContent(item.Content)
		if err != nil {
			return model.LLMGatewayChatInput{}, err
		}
		messages = append(messages, model.LLMGatewayMessage{Role: item.Role, Content: content})
	}
	return model.LLMGatewayChatInput{Model: req.Model, Messages: messages, Temperature: req.Temperature, MaxTokens: req.MaxTokens}, nil
}

func parseGeminiModelAction(value string) (string, string, error) {
	action := strings.TrimPrefix(strings.TrimSpace(value), "/")
	separator := strings.LastIndex(action, ":")
	if separator <= 0 || separator == len(action)-1 {
		return "", "", badGatewayRequest("Gemini 模型调用路径无效")
	}
	modelName := strings.TrimPrefix(action[:separator], "models/")
	operation := action[separator+1:]
	if strings.Contains(modelName, "/") || modelName == "" {
		return "", "", badGatewayRequest("Gemini 模型名称无效")
	}
	return modelName, operation, nil
}

func parseGeminiGenerateRequest(c *gin.Context, modelName string) (model.LLMGatewayChatInput, error) {
	var req struct {
		SystemInstruction struct {
			Parts []json.RawMessage `json:"parts"`
		} `json:"systemInstruction"`
		Contents []struct {
			Role  string            `json:"role"`
			Parts []json.RawMessage `json:"parts"`
		} `json:"contents"`
		GenerationConfig struct {
			Temperature     *float64 `json:"temperature"`
			MaxOutputTokens int      `json:"maxOutputTokens"`
		} `json:"generationConfig"`
		Tools json.RawMessage `json:"tools"`
	}
	if err := c.ShouldBindJSON(&req); err != nil {
		return model.LLMGatewayChatInput{}, badGatewayRequest("请求 JSON 格式无效")
	}
	if hasJSONValue(req.Tools) {
		return model.LLMGatewayChatInput{}, unsupportedGatewayRequest("当前 MVP 不支持 tools/function calling")
	}
	messages := make([]model.LLMGatewayMessage, 0, len(req.Contents)+1)
	if len(req.SystemInstruction.Parts) > 0 {
		text, err := parseGeminiTextParts(req.SystemInstruction.Parts)
		if err != nil {
			return model.LLMGatewayChatInput{}, err
		}
		messages = append(messages, model.LLMGatewayMessage{Role: "system", Content: text})
	}
	for _, content := range req.Contents {
		text, err := parseGeminiTextParts(content.Parts)
		if err != nil {
			return model.LLMGatewayChatInput{}, err
		}
		role := strings.TrimSpace(content.Role)
		if role == "model" {
			role = "assistant"
		}
		messages = append(messages, model.LLMGatewayMessage{Role: role, Content: text})
	}
	return model.LLMGatewayChatInput{Model: modelName, Messages: messages, Temperature: req.GenerationConfig.Temperature, MaxTokens: req.GenerationConfig.MaxOutputTokens}, nil
}

func parseGeminiTextParts(parts []json.RawMessage) (string, error) {
	texts := make([]string, 0, len(parts))
	for _, raw := range parts {
		var part map[string]json.RawMessage
		if err := json.Unmarshal(raw, &part); err != nil {
			return "", badGatewayRequest("Gemini parts 格式无效")
		}
		if len(part) != 1 {
			return "", unsupportedGatewayRequest("当前 MVP 仅支持 Gemini 文本 parts")
		}
		rawText, ok := part["text"]
		if !ok {
			return "", unsupportedGatewayRequest("当前 MVP 仅支持 Gemini 文本 parts")
		}
		var text string
		if err := json.Unmarshal(rawText, &text); err != nil {
			return "", badGatewayRequest("Gemini text part 格式无效")
		}
		texts = append(texts, text)
	}
	return strings.Join(texts, ""), nil
}

func parseTextContent(raw json.RawMessage) (string, error) {
	if !hasJSONValue(raw) {
		return "", nil
	}
	var text string
	if err := json.Unmarshal(raw, &text); err == nil {
		return text, nil
	}
	var blocks []map[string]json.RawMessage
	if err := json.Unmarshal(raw, &blocks); err != nil {
		return "", badGatewayRequest("消息 content 格式无效")
	}
	texts := make([]string, 0, len(blocks))
	for _, block := range blocks {
		blockType := ""
		if rawType, ok := block["type"]; ok {
			_ = json.Unmarshal(rawType, &blockType)
		}
		if blockType != "" && blockType != "text" && blockType != "input_text" && blockType != "output_text" {
			return "", unsupportedGatewayRequest("当前 MVP 仅支持文本 content blocks")
		}
		rawText, ok := block["text"]
		if !ok {
			return "", unsupportedGatewayRequest("当前 MVP 仅支持文本 content blocks")
		}
		var value string
		if err := json.Unmarshal(rawText, &value); err != nil {
			return "", badGatewayRequest("content block 格式无效")
		}
		texts = append(texts, value)
	}
	return strings.Join(texts, ""), nil
}

func hasJSONValue(raw json.RawMessage) bool {
	value := strings.TrimSpace(string(raw))
	return value != "" && value != "null" && value != "[]" && value != "{}"
}

func badGatewayRequest(message string) error {
	return &model.LLMGatewayError{Status: http.StatusBadRequest, Code: "invalid_request", Message: message}
}

func unsupportedGatewayRequest(message string) error {
	return &model.LLMGatewayError{Status: http.StatusBadRequest, Code: "unsupported_feature", Message: message}
}

func writeLLMGatewayError(c *gin.Context, protocol string, err error) {
	status := http.StatusInternalServerError
	code := "gateway_error"
	message := "模型网关请求失败"
	var gatewayErr *model.LLMGatewayError
	switch {
	case errors.As(err, &gatewayErr):
		status = gatewayErr.Status
		code = gatewayErr.Code
		message = gatewayErr.Message
	case errors.Is(err, service.ErrLLMGatewayModelNotRouted):
		status, code, message = http.StatusBadRequest, "model_not_routed", "模型未配置到任何网关连接"
	case errors.Is(err, service.ErrLLMGatewayUnauthorized):
		status, code, message = http.StatusUnauthorized, "invalid_api_key", "客户端 API Key 无效或已撤销"
	case errors.Is(err, auth.ErrNotConfigured):
		status, code, message = http.StatusServiceUnavailable, "gateway_not_configured", "模型网关密钥加密服务未配置"
	case errors.Is(err, service.ErrInvalid), errors.Is(err, repository.ErrNotFound):
		status, code, message = http.StatusBadRequest, "gateway_not_configured", "请先配置可用的模型网关连接"
	}
	writeNativeError(c, protocol, status, code, message)
}

func writeNativeError(c *gin.Context, protocol string, status int, code, message string) {
	switch protocol {
	case service.LLMProtocolAnthropic:
		c.JSON(status, gin.H{"type": "error", "error": gin.H{"type": code, "message": message}})
	case service.LLMProtocolGemini:
		c.JSON(status, gin.H{"error": gin.H{"code": status, "message": message, "status": http.StatusText(status)}})
	default:
		c.JSON(status, gin.H{"error": gin.H{"message": message, "type": code, "code": code}})
	}
}

func normalizeOpenAIFinishReason(reason string) string {
	switch strings.ToLower(reason) {
	case "length", "max_tokens", "max_tokens_reached":
		return "length"
	case "stop", "end_turn", "stop_sequence":
		return "stop"
	default:
		return reason
	}
}

func normalizeAnthropicStopReason(reason string) string {
	switch strings.ToLower(reason) {
	case "length", "max_tokens", "max_tokens_reached":
		return "max_tokens"
	case "stop", "end_turn", "stop_sequence", "":
		return "end_turn"
	default:
		return reason
	}
}

func normalizeGeminiFinishReason(reason string) string {
	switch strings.ToLower(reason) {
	case "length", "max_tokens", "max_tokens_reached":
		return "MAX_TOKENS"
	case "stop", "end_turn", "stop_sequence", "":
		return "STOP"
	default:
		return strings.ToUpper(reason)
	}
}

func newGatewayID(prefix string) string { return prefix + uuid.NewString() }
