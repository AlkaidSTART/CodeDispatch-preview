package service

import (
	"context"
	"encoding/json"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"

	"codedispatch-preview/internal/auth"
	"codedispatch-preview/internal/config"
	"codedispatch-preview/internal/model"
)

func TestLLMGatewayConnectionAndClientKeyLifecycle(t *testing.T) {
	app, store := newLLMTestApp(t, config.LLMConfig{})
	ctx := auth.WithUserID(context.Background(), "user-protocols")

	openai, err := app.SaveLLMGatewayConnection(ctx, "", model.LLMGatewayConnectionInput{
		Name:            "OpenAI 主线路",
		Protocol:        LLMProtocolOpenAI,
		BaseURL:         "https://openai.example/v1/",
		APIKey:          "sk-openai-secret-1111",
		AvailableModels: []string{"gpt-4.1", "gpt-4.1-mini"},
	})
	if err != nil {
		t.Fatalf("save openai connection: %v", err)
	}
	anthropic, err := app.SaveLLMGatewayConnection(ctx, "", model.LLMGatewayConnectionInput{
		Name:            "Claude 线路",
		Protocol:        LLMProtocolAnthropic,
		BaseURL:         "https://anthropic.example",
		APIKey:          "sk-ant-secret-2222",
		AvailableModels: []string{"claude-sonnet-4"},
	})
	if err != nil {
		t.Fatalf("save anthropic connection: %v", err)
	}
	gemini, err := app.SaveLLMGatewayConnection(ctx, "", model.LLMGatewayConnectionInput{
		Name:            "Gemini 线路",
		Protocol:        LLMProtocolGemini,
		BaseURL:         "https://gemini.example/v1beta",
		APIKey:          "gemini-secret-3333",
		AvailableModels: []string{"gemini-2.5-pro"},
	})
	if err != nil {
		t.Fatalf("save gemini connection: %v", err)
	}

	connections, err := app.ListLLMGatewayConnections(ctx)
	if err != nil || len(connections) != 3 {
		t.Fatalf("list connections = %d, err=%v", len(connections), err)
	}
	if openai.BaseURL != "https://openai.example/v1" || !openai.HasAPIKey || openai.APIKeyHint != "sk-...1111" {
		t.Fatalf("unexpected openai connection: %+v", openai)
	}
	stored := store.connections[anthropic.ID]
	if string(stored.APIKeyEncrypted) == "" || strings.Contains(string(stored.APIKeyEncrypted), "sk-ant-secret-2222") {
		t.Fatal("expected anthropic API key to be encrypted at rest")
	}

	updated, err := app.SaveLLMGatewayConnection(ctx, anthropic.ID, model.LLMGatewayConnectionInput{
		Name:            "Claude 主线路",
		Protocol:        LLMProtocolAnthropic,
		BaseURL:         "https://anthropic.example/v1",
		AvailableModels: []string{"claude-sonnet-4", "claude-opus-4"},
	})
	if err != nil {
		t.Fatalf("update anthropic connection: %v", err)
	}
	if !updated.HasAPIKey || updated.APIKeyHint != "sk-...2222" {
		t.Fatalf("expected encrypted key to be preserved: %+v", updated)
	}

	models, err := app.ListLLMGatewayModels(ctx, "user-protocols")
	if err != nil {
		t.Fatalf("list gateway models: %v", err)
	}
	if len(models) != 5 || models[0].ID != "claude-opus-4" || models[4].ID != "gpt-4.1-mini" {
		t.Fatalf("unexpected gateway model list: %+v", models)
	}

	created, err := app.CreateLLMGatewayClientKey(ctx, "OpenCode Runner")
	if err != nil {
		t.Fatalf("create client key: %v", err)
	}
	if !strings.HasPrefix(created.Key, "cdgw_") || created.KeyPrefix == "" || created.Key == created.KeyPrefix {
		t.Fatalf("unexpected client key response: %+v", created)
	}
	if strings.Contains(store.clientKeys[created.ID].KeyHash, created.Key) {
		t.Fatal("client key must be stored as a hash, not plaintext")
	}
	userID, err := app.AuthenticateLLMGatewayClientKey(ctx, created.Key)
	if err != nil || userID != "user-protocols" {
		t.Fatalf("authenticate client key user=%q err=%v", userID, err)
	}
	keys, err := app.ListLLMGatewayClientKeys(ctx)
	if err != nil || len(keys) != 1 || keys[0].ID != created.ID {
		t.Fatalf("list client keys=%+v err=%v", keys, err)
	}
	if err := app.RevokeLLMGatewayClientKey(ctx, created.ID); err != nil {
		t.Fatalf("revoke client key: %v", err)
	}
	if _, err := app.AuthenticateLLMGatewayClientKey(ctx, created.Key); err != ErrLLMGatewayUnauthorized {
		t.Fatalf("expected revoked key to fail, got %v", err)
	}

	if err := app.DeleteLLMGatewayConnection(ctx, gemini.ID); err != nil {
		t.Fatalf("delete gemini connection: %v", err)
	}
	connections, err = app.ListLLMGatewayConnections(ctx)
	if err != nil || len(connections) != 2 {
		t.Fatalf("connections after delete = %d, err=%v", len(connections), err)
	}
}

func TestLLMGatewayProtocolModelProbe(t *testing.T) {
	tests := []struct {
		name         string
		protocol     string
		basePath     string
		authHeader   string
		authValue    string
		headerValue  string
		body         string
		wantModel    string
		expectedPath string
	}{
		{name: "openai", protocol: LLMProtocolOpenAI, basePath: "/v1", authHeader: "Authorization", authValue: "sk-openai", headerValue: "Bearer sk-openai", body: `{"data":[{"id":"gpt-4.1"}]}`, wantModel: "gpt-4.1", expectedPath: "/v1/models"},
		{name: "anthropic", protocol: LLMProtocolAnthropic, basePath: "", authHeader: "x-api-key", authValue: "sk-anthropic", headerValue: "sk-anthropic", body: `{"data":[{"id":"claude-sonnet-4"}]}`, wantModel: "claude-sonnet-4", expectedPath: "/v1/models"},
		{name: "gemini", protocol: LLMProtocolGemini, basePath: "/v1beta", authHeader: "x-goog-api-key", authValue: "gemini-key", headerValue: "gemini-key", body: `{"models":[{"name":"models/gemini-2.5-pro"}]}`, wantModel: "gemini-2.5-pro", expectedPath: "/v1beta/models"},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			var seenPath, seenHeader string
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				seenPath = r.URL.Path
				seenHeader = r.Header.Get(test.authHeader)
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(test.body))
			}))
			defer server.Close()

			app, _ := newLLMTestApp(t, config.LLMConfig{})
			app.SetLLMHTTPClient(server.Client())
			ctx := auth.WithUserID(context.Background(), "probe-user-"+test.name)
			result, err := app.TestLLMGateway(ctx, model.LLMGatewayTestInput{Protocol: test.protocol, BaseURL: server.URL + test.basePath, APIKey: test.authValue})
			if err != nil {
				t.Fatalf("probe error: %v", err)
			}
			if !result.OK || len(result.Models) != 1 || result.Models[0] != test.wantModel {
				t.Fatalf("unexpected probe result: %+v path=%s", result, seenPath)
			}
			if seenHeader != test.headerValue {
				t.Fatalf("auth header %s=%q, want %q", test.authHeader, seenHeader, test.headerValue)
			}
			if seenPath != test.expectedPath {
				t.Fatalf("path=%q, want %q", seenPath, test.expectedPath)
			}
		})
	}
}

func TestLLMGatewayCrossProtocolUpstreamAdapters(t *testing.T) {
	tests := []struct {
		name        string
		protocol    string
		basePath    string
		authName    string
		authValue   string
		headerValue string
		response    string
		verify      func(*testing.T, map[string]any)
		wantText    string
	}{
		{
			name: "openai", protocol: LLMProtocolOpenAI, basePath: "/v1", authName: "Authorization", authValue: "openai-key", headerValue: "Bearer openai-key",
			response: `{"id":"chatcmpl-1","choices":[{"message":{"content":"openai-ok"},"finish_reason":"stop"}],"usage":{"prompt_tokens":3,"completion_tokens":2}}`,
			verify: func(t *testing.T, body map[string]any) {
				messages := body["messages"].([]any)
				if len(messages) != 2 || messages[0].(map[string]any)["role"] != "system" || body["stream"] != false {
					t.Fatalf("unexpected openai payload: %+v", body)
				}
			},
			wantText: "openai-ok",
		},
		{
			name: "anthropic", protocol: LLMProtocolAnthropic, basePath: "", authName: "x-api-key", authValue: "anthropic-key", headerValue: "anthropic-key",
			response: `{"id":"msg-1","content":[{"type":"text","text":"claude-ok"}],"stop_reason":"end_turn","usage":{"input_tokens":4,"output_tokens":3}}`,
			verify: func(t *testing.T, body map[string]any) {
				if body["system"] != "be concise" || body["stream"] != false || body["max_tokens"] != float64(256) {
					t.Fatalf("unexpected anthropic payload: %+v", body)
				}
				if messages := body["messages"].([]any); len(messages) != 1 || messages[0].(map[string]any)["role"] != "user" {
					t.Fatalf("unexpected anthropic messages: %+v", body["messages"])
				}
			},
			wantText: "claude-ok",
		},
		{
			name: "gemini", protocol: LLMProtocolGemini, basePath: "/v1beta", authName: "x-goog-api-key", authValue: "gemini-key", headerValue: "gemini-key",
			response: `{"candidates":[{"content":{"role":"model","parts":[{"text":"gemini-ok"}]},"finishReason":"STOP"}],"usageMetadata":{"promptTokenCount":5,"candidatesTokenCount":4}}`,
			verify: func(t *testing.T, body map[string]any) {
				system := body["systemInstruction"].(map[string]any)["parts"].([]any)
				if system[0].(map[string]any)["text"] != "be concise" {
					t.Fatalf("unexpected gemini system instruction: %+v", body)
				}
				contents := body["contents"].([]any)
				if len(contents) != 1 || contents[0].(map[string]any)["role"] != "user" {
					t.Fatalf("unexpected gemini contents: %+v", body["contents"])
				}
			},
			wantText: "gemini-ok",
		},
	}
	for _, test := range tests {
		t.Run(test.name, func(t *testing.T) {
			var seenAuth string
			server := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
				seenAuth = r.Header.Get(test.authName)
				var body map[string]any
				if err := json.NewDecoder(r.Body).Decode(&body); err != nil {
					t.Fatalf("decode upstream body: %v", err)
				}
				test.verify(t, body)
				w.Header().Set("Content-Type", "application/json")
				_, _ = w.Write([]byte(test.response))
			}))
			defer server.Close()

			app, _ := newLLMTestApp(t, config.LLMConfig{})
			app.SetLLMHTTPClient(server.Client())
			ctx := auth.WithUserID(context.Background(), "chat-user-"+test.name)
			if _, err := app.SaveLLMGatewayConnection(ctx, "", model.LLMGatewayConnectionInput{
				Name:            test.name,
				Protocol:        test.protocol,
				BaseURL:         server.URL + test.basePath,
				APIKey:          test.authValue,
				AvailableModels: []string{"shared-model"},
			}); err != nil {
				t.Fatalf("save connection: %v", err)
			}
			temperature := 0.2
			output, err := app.GenerateLLMGateway(ctx, "chat-user-"+test.name, model.LLMGatewayChatInput{
				Model:       "shared-model",
				Messages:    []model.LLMGatewayMessage{{Role: "system", Content: "be concise"}, {Role: "user", Content: "hello"}},
				Temperature: &temperature,
				MaxTokens:   256,
			})
			if err != nil {
				t.Fatalf("generate: %v", err)
			}
			if output.Text != test.wantText || output.InputTokens == 0 || output.OutputTokens == 0 {
				t.Fatalf("unexpected output: %+v", output)
			}
			if seenAuth != test.headerValue {
				t.Fatalf("auth=%q, want %q", seenAuth, test.headerValue)
			}
		})
	}
}

func TestLLMGatewayRoutesModelAcrossConnections(t *testing.T) {
	var called string
	openaiServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		called = "openai"
		_, _ = w.Write([]byte(`{"choices":[{"message":{"content":"openai"},"finish_reason":"stop"}]}`))
	}))
	defer openaiServer.Close()
	anthropicServer := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		called = "anthropic"
		_, _ = w.Write([]byte(`{"content":[{"type":"text","text":"anthropic"}],"stop_reason":"end_turn"}`))
	}))
	defer anthropicServer.Close()

	app, _ := newLLMTestApp(t, config.LLMConfig{})
	app.SetLLMHTTPClient(openaiServer.Client())
	ctx := auth.WithUserID(context.Background(), "route-user")
	if _, err := app.SaveLLMGatewayConnection(ctx, "", model.LLMGatewayConnectionInput{Name: "oa", Protocol: LLMProtocolOpenAI, BaseURL: openaiServer.URL + "/v1", APIKey: "oa-key", AvailableModels: []string{"gpt-route"}}); err != nil {
		t.Fatal(err)
	}
	if _, err := app.SaveLLMGatewayConnection(ctx, "", model.LLMGatewayConnectionInput{Name: "an", Protocol: LLMProtocolAnthropic, BaseURL: anthropicServer.URL, APIKey: "an-key", AvailableModels: []string{"claude-route"}}); err != nil {
		t.Fatal(err)
	}

	output, err := app.GenerateLLMGateway(ctx, "route-user", model.LLMGatewayChatInput{Model: "claude-route", Messages: []model.LLMGatewayMessage{{Role: "user", Content: "hello"}}})
	if err != nil {
		t.Fatalf("generate anthropic route: %v", err)
	}
	if called != "anthropic" || output.Text != "anthropic" {
		t.Fatalf("unexpected route output=%+v called=%s", output, called)
	}
	if _, err := app.GenerateLLMGateway(ctx, "route-user", model.LLMGatewayChatInput{Model: "unknown-model", Messages: []model.LLMGatewayMessage{{Role: "user", Content: "hello"}}}); err == nil || !strings.Contains(err.Error(), "未配置") {
		t.Fatalf("expected model_not_routed error, got %v", err)
	}
}
