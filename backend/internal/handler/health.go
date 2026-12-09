package handler

import (
	"time"

	"codedispatch-preview/pkg/response"

	"github.com/gin-gonic/gin"
)

// HealthHandler handles health check and readiness endpoints.
type HealthHandler struct {
	serviceName string
}

func NewHealthHandler(serviceName string) *HealthHandler {
	return &HealthHandler{serviceName: serviceName}
}

// Healthz returns service liveness information.
func (h *HealthHandler) Healthz(c *gin.Context) {
	response.OK(c, gin.H{
		"status":  "ok",
		"service": h.serviceName,
		"time":    time.Now().UTC().Format(time.RFC3339),
	})
}

// Ping returns a simple pong response under /api/v1.
func (h *HealthHandler) Ping(c *gin.Context) {
	response.OK(c, gin.H{
		"message": "pong",
	})
}
