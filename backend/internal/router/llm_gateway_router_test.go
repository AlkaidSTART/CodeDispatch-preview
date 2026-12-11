package router_test

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"

	"codedispatch-preview/internal/config"
	"codedispatch-preview/internal/model"
	"codedispatch-preview/internal/repository"
	"codedispatch-preview/internal/router"
	"codedispatch-preview/internal/service"
)

type gatewayTestStore struct {
	*testStore
	connections map[string]model.StoredLLMGatewayConnection
	clientKeys  map[string]model.StoredLLMGatewayClientKey
}

func newGatewayTestStore() *gatewayTestStore {
	return &gatewayTestStore{
		testStore:   newTestStore(),
		connections: map[string]model.StoredLLMGatewayConnection{},
		clientKeys:  map[string]model.StoredLLMGatewayClientKey{},
	}
}

func (s *gatewayTestStore) ListLLMGatewayConnections(_ context.Context, userID string) ([]model.StoredLLMGatewayConnection, error) {
	result := []model.StoredLLMGatewayConnection{}
	for _, connection := range s.connections {
		if connection.UserID == userID {
			result = append(result, connection)
		}
	}
	return result, nil
}

func (s *gatewayTestStore) GetLLMGatewayConnection(_ context.Context, userID, connectionID string) (model.StoredLLMGatewayConnection, error) {
	connection, ok := s.connections[connectionID]
	if !ok || connection.UserID != userID {
		return model.StoredLLMGatewayConnection{}, repository.ErrNotFound
	}
	return connection, nil
}

func (s *gatewayTestStore) CreateLLMGatewayConnection(_ context.Context, connection model.StoredLLMGatewayConnection) (model.StoredLLMGatewayConnection, error) {
	now := time.Now().UTC()
	connection.CreatedAt, connection.UpdatedAt = now, now
	s.connections[connection.ID] = connection
	return connection, nil
}

func (s *gatewayTestStore) UpdateLLMGatewayConnection(_ context.Context, connection model.StoredLLMGatewayConnection) (model.StoredLLMGatewayConnection, error) {
	existing, ok := s.connections[connection.ID]
	if !ok || existing.UserID != connection.UserID {
		return model.StoredLLMGatewayConnection{}, repository.ErrNotFound
	}
	connection.CreatedAt = existing.CreatedAt
	connection.UpdatedAt = time.Now().UTC()
	s.connections[connection.ID] = connection
	return connection, nil
}

func (s *gatewayTestStore) DeleteLLMGatewayConnection(_ context.Context, userID, connectionID string) error {
	connection, ok := s.connections[connectionID]
	if !ok || connection.UserID != userID {
		return repository.ErrNotFound
	}
	delete(s.connections, connectionID)
	return nil
}

func (s *gatewayTestStore) CreateLLMGatewayClientKey(_ context.Context, key model.StoredLLMGatewayClientKey) (model.StoredLLMGatewayClientKey, error) {
	key.CreatedAt = time.Now().UTC()
	s.clientKeys[key.ID] = key
	return key, nil
}

func (s *gatewayTestStore) ListLLMGatewayClientKeys(_ context.Context, userID string) ([]model.StoredLLMGatewayClientKey, error) {
	result := []model.StoredLLMGatewayClientKey{}
	for _, key := range s.clientKeys {
		if key.UserID == userID {
			result = append(result, key)
		}
	}
	return result, nil
}

func (s *gatewayTestStore) GetActiveLLMGatewayClientKeyByHash(_ context.Context, hash string) (model.StoredLLMGatewayClientKey, error) {
	for _, key := range s.clientKeys {
		if key.KeyHash == hash && key.RevokedAt == nil {
			return key, nil
		}
	}
	return model.StoredLLMGatewayClientKey{}, repository.ErrNotFound
}

func (s *gatewayTestStore) RevokeLLMGatewayClientKey(_ context.Context, userID, keyID string) error {
	key, ok := s.clientKeys[keyID]
	if !ok || key.UserID != userID {
		return repository.ErrNotFound
	}
	now := time.Now().UTC()
	key.RevokedAt = &now
	s.clientKeys[keyID] = key
	return nil
}

func (s *gatewayTestStore) TouchLLMGatewayClientKey(context.Context, string) error { return nil }

func TestPublicGatewayAcceptsThreeProtocolsAndRejectsRevokedKey(t *testing.T) {
	var upstreamPath string
	upstream := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		upstreamPath = r.URL.Path
		w.Header().Set("Content-Type", "application/json")
		_, _ = w.Write([]byte(`{"id":"chatcmpl-upstream","choices":[{"message":{"content":"gateway-ok"},"finish_reason":"stop"}],"usage":{"prompt_tokens":2,"completion_tokens":3}}`))
	}))
	defer upstream.Close()

	store := newGatewayTestStore()
	cfg := &config.Config{
		Server: config.ServerConfig{Mode: "test", CORSAllowOrigins: []string{"http://localhost:5173"}},
		Auth:   config.AuthConfig{EncryptionKey: "12345678901234567890123456789012", FrontendURL: "http://localhost:5173", BackendURL: "http://localhost:8080"},
	}
	app := service.New(store, nil, cfg)
	app.SetLLMHTTPClient(upstream.Client())
	r := router.New(cfg, slog.New(slog.NewTextHandler(io.Discard, nil)), app)

	session := &http.Cookie{Name: "codedispatch_session", Value: "test-session"}
	saveConnection := httptest.NewRequest(http.MethodPost, "/api/v1/llm/connections", strings.NewReader(`{"name":"OpenAI","protocol":"openai","base_url":"`+upstream.URL+`/v1","api_key":"sk-upstream","available_models":["gateway-model"]}`))
	saveConnection.AddCookie(session)
	saveConnection.Header.Set("Origin", cfg.Auth.FrontendURL)
	saveConnection.Header.Set("Content-Type", "application/json")
	saveRec := httptest.NewRecorder()
	r.ServeHTTP(saveRec, saveConnection)
	if saveRec.Code != http.StatusCreated {
		t.Fatalf("save connection status=%d body=%s", saveRec.Code, saveRec.Body.String())
	}

	createKey := httptest.NewRequest(http.MethodPost, "/api/v1/llm/client-keys", strings.NewReader(`{"name":"runner"}`))
	createKey.AddCookie(session)
	createKey.Header.Set("Origin", cfg.Auth.FrontendURL)
	createKey.Header.Set("Content-Type", "application/json")
	createKeyRec := httptest.NewRecorder()
	r.ServeHTTP(createKeyRec, createKey)
	if createKeyRec.Code != http.StatusCreated {
		t.Fatalf("create key status=%d body=%s", createKeyRec.Code, createKeyRec.Body.String())
	}
	var keyEnvelope struct {
		Data struct {
			ID  string `json:"id"`
			Key string `json:"key"`
		} `json:"data"`
	}
	if err := json.Unmarshal(createKeyRec.Body.Bytes(), &keyEnvelope); err != nil || keyEnvelope.Data.Key == "" {
		t.Fatalf("decode key: %v body=%s", err, createKeyRec.Body.String())
	}

	requests := []struct {
		name   string
		method string
		path   string
		body   string
		header string
		value  string
		text   string
	}{
		{name: "openai", method: http.MethodPost, path: "/v1/chat/completions", body: `{"model":"gateway-model","messages":[{"role":"user","content":"hello"}]}`, header: "Authorization", value: "Bearer " + keyEnvelope.Data.Key, text: "gateway-ok"},
		{name: "anthropic", method: http.MethodPost, path: "/v1/messages", body: `{"model":"gateway-model","max_tokens":32,"messages":[{"role":"user","content":[{"type":"text","text":"hello"}]}]}`, header: "x-api-key", value: keyEnvelope.Data.Key, text: "gateway-ok"},
		{name: "gemini", method: http.MethodPost, path: "/v1beta/models/gateway-model:generateContent", body: `{"contents":[{"role":"user","parts":[{"text":"hello"}]}]}`, header: "x-goog-api-key", value: keyEnvelope.Data.Key, text: "gateway-ok"},
	}
	for _, request := range requests {
		t.Run(request.name, func(t *testing.T) {
			req := httptest.NewRequest(request.method, request.path, strings.NewReader(request.body))
			req.Header.Set(request.header, request.value)
			req.Header.Set("Content-Type", "application/json")
			rec := httptest.NewRecorder()
			r.ServeHTTP(rec, req)
			if rec.Code != http.StatusOK {
				t.Fatalf("status=%d body=%s", rec.Code, rec.Body.String())
			}
			if !strings.Contains(rec.Body.String(), request.text) {
				t.Fatalf("body=%s", rec.Body.String())
			}
			if upstreamPath != "/v1/chat/completions" {
				t.Fatalf("upstream path=%q", upstreamPath)
			}
		})
	}

	revokeKey := httptest.NewRequest(http.MethodDelete, "/api/v1/llm/client-keys/"+keyEnvelope.Data.ID, nil)
	revokeKey.AddCookie(session)
	revokeKey.Header.Set("Origin", cfg.Auth.FrontendURL)
	revokeRec := httptest.NewRecorder()
	r.ServeHTTP(revokeRec, revokeKey)
	if revokeRec.Code != http.StatusNoContent {
		t.Fatalf("revoke key status=%d body=%s", revokeRec.Code, revokeRec.Body.String())
	}

	revokedCall := httptest.NewRequest(http.MethodPost, "/v1/chat/completions", strings.NewReader(`{"model":"gateway-model","messages":[{"role":"user","content":"hello"}]}`))
	revokedCall.Header.Set("Authorization", "Bearer "+keyEnvelope.Data.Key)
	revokedCall.Header.Set("Content-Type", "application/json")
	revokedRec := httptest.NewRecorder()
	r.ServeHTTP(revokedRec, revokedCall)
	if revokedRec.Code != http.StatusUnauthorized {
		t.Fatalf("revoked key status=%d body=%s", revokedRec.Code, revokedRec.Body.String())
	}
}

func TestPublicGatewayRejectsStreamingAndNonTextContent(t *testing.T) {
	store := newGatewayTestStore()
	cfg := &config.Config{Server: config.ServerConfig{Mode: "test"}, Auth: config.AuthConfig{EncryptionKey: "12345678901234567890123456789012", FrontendURL: "http://localhost:5173", BackendURL: "http://localhost:8080"}}
	app := service.New(store, nil, cfg)
	r := router.New(cfg, slog.New(slog.NewTextHandler(io.Discard, nil)), app)
	session := &http.Cookie{Name: "codedispatch_session", Value: "test-session"}
	for _, body := range []string{
		`{"name":"OpenAI","protocol":"openai","base_url":"https://openai.example/v1","api_key":"key","available_models":["gateway-model"]}`,
	} {
		req := httptest.NewRequest(http.MethodPost, "/api/v1/llm/connections", strings.NewReader(body))
		req.AddCookie(session)
		req.Header.Set("Origin", cfg.Auth.FrontendURL)
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		if rec.Code != http.StatusCreated {
			t.Fatalf("save connection status=%d body=%s", rec.Code, rec.Body.String())
		}
	}
	createKey := httptest.NewRequest(http.MethodPost, "/api/v1/llm/client-keys", strings.NewReader(`{"name":"runner"}`))
	createKey.AddCookie(session)
	createKey.Header.Set("Origin", cfg.Auth.FrontendURL)
	createKey.Header.Set("Content-Type", "application/json")
	createKeyRec := httptest.NewRecorder()
	r.ServeHTTP(createKeyRec, createKey)
	var keyEnvelope struct {
		Data struct {
			Key string `json:"key"`
		} `json:"data"`
	}
	_ = json.Unmarshal(createKeyRec.Body.Bytes(), &keyEnvelope)

	for _, test := range []struct {
		path string
		body string
	}{
		{path: "/v1/chat/completions", body: `{"model":"gateway-model","stream":true,"messages":[{"role":"user","content":"hello"}]}`},
		{path: "/v1/chat/completions", body: `{"model":"gateway-model","messages":[{"role":"user","content":[{"type":"image_url","image_url":{"url":"https://example.com/a.png"}}]}]}`},
		{path: "/v1/messages", body: `{"model":"gateway-model","max_tokens":16,"tools":[{"name":"x"}],"messages":[{"role":"user","content":"hello"}]}`},
		{path: "/v1beta/models/gateway-model:streamGenerateContent", body: `{"contents":[{"role":"user","parts":[{"text":"hello"}]}]}`},
	} {
		req := httptest.NewRequest(http.MethodPost, test.path, strings.NewReader(test.body))
		req.Header.Set("Authorization", "Bearer "+keyEnvelope.Data.Key)
		req.Header.Set("Content-Type", "application/json")
		rec := httptest.NewRecorder()
		r.ServeHTTP(rec, req)
		if rec.Code != http.StatusBadRequest {
			t.Fatalf("%s status=%d body=%s", test.path, rec.Code, rec.Body.String())
		}
	}
}
