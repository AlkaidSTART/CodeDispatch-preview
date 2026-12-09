package router_test

import (
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"codedispatch-preview/internal/config"
	"codedispatch-preview/internal/middleware"
	"codedispatch-preview/internal/router"
	"codedispatch-preview/pkg/response"
)

func newTestRouter() http.Handler {
	cfg := &config.Config{
		Server: config.ServerConfig{
			Mode:             "test",
			CORSAllowOrigins: []string{"http://localhost:5173"},
		},
	}
	logger := slog.New(slog.NewTextHandler(io.Discard, nil))
	return router.New(cfg, logger)
}

func TestHealthz(t *testing.T) {
	r := newTestRouter()

	req := httptest.NewRequest(http.MethodGet, "/healthz", nil)
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", rec.Code)
	}
	if rec.Header().Get(middleware.RequestIDHeader) == "" {
		t.Fatalf("expected %s response header to be set", middleware.RequestIDHeader)
	}

	var env response.Envelope
	if err := json.Unmarshal(rec.Body.Bytes(), &env); err != nil {
		t.Fatalf("failed to decode response: %v", err)
	}
	if env.Code != 0 {
		t.Fatalf("expected code 0, got %d", env.Code)
	}
}

func TestPing(t *testing.T) {
	r := newTestRouter()

	req := httptest.NewRequest(http.MethodGet, "/api/v1/ping", nil)
	req.Header.Set(middleware.RequestIDHeader, "test-req-123")
	rec := httptest.NewRecorder()
	r.ServeHTTP(rec, req)

	if rec.Code != http.StatusOK {
		t.Fatalf("expected status 200, got %d", rec.Code)
	}
	if got := rec.Header().Get(middleware.RequestIDHeader); got != "test-req-123" {
		t.Fatalf("expected request id test-req-123, got %q", got)
	}
}
