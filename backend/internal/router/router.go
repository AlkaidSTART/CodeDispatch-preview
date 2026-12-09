package router

import (
	"log/slog"

	"codedispatch-preview/internal/config"
	"codedispatch-preview/internal/handler"
	"codedispatch-preview/internal/middleware"

	"github.com/gin-gonic/gin"
)

// New builds and configures the Gin engine with global middlewares and routes.
func New(cfg *config.Config, logger *slog.Logger) *gin.Engine {
	gin.SetMode(cfg.Server.Mode)

	r := gin.New()
	r.Use(
		gin.Recovery(),
		middleware.RequestID(),
		middleware.Logger(logger),
		middleware.CORS(cfg.Server.CORSAllowOrigins),
	)

	healthHandler := handler.NewHealthHandler("codedispatch-backend")

	// Liveness probe
	r.GET("/healthz", healthHandler.Healthz)

	// API v1 routes
	v1 := r.Group("/api/v1")
	{
		v1.GET("/ping", healthHandler.Ping)

		// Future domain route groups:
		// auth := v1.Group("/auth")
		// repos := v1.Group("/repos")
		// plans := v1.Group("/plans")
		// webhooks := v1.Group("/webhooks")
	}

	return r
}
