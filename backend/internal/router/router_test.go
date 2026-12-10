package router_test

import (
	"context"
	"encoding/json"
	"io"
	"log/slog"
	"net/http"
	"net/http/httptest"
	"testing"

	"codedispatch-preview/internal/config"
	"codedispatch-preview/internal/middleware"
	"codedispatch-preview/internal/model"
	"codedispatch-preview/internal/router"
	"codedispatch-preview/internal/service"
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
	return router.New(cfg, logger, service.New(testStore{}, nil, cfg))
}

type testStore struct{}

func (testStore) ListRepositories(context.Context) ([]model.Repository, error) {
	return []model.Repository{}, nil
}
func (testStore) CreateRepository(context.Context, model.Repository) (model.Repository, error) {
	return model.Repository{}, nil
}
func (testStore) ListIssuePlans(context.Context, string, int, int) ([]model.IssuePlan, error) {
	return []model.IssuePlan{}, nil
}
func (testStore) GetIssuePlan(context.Context, string) (model.IssuePlan, error) {
	return model.IssuePlan{}, service.ErrNotFound
}
func (testStore) ImportIssue(context.Context, model.IssuePlan) (model.IssuePlan, bool, error) {
	return model.IssuePlan{}, false, nil
}
func (testStore) InboxSummary(context.Context) (model.InboxSummary, error) {
	return model.InboxSummary{}, nil
}
func (testStore) RunsSummary(context.Context, int) (model.RunsSummary, error) {
	return model.RunsSummary{ActiveRuns: []model.ActiveRun{}}, nil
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
