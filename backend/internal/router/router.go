package router

import (
	"log/slog"

	"codedispatch-preview/internal/config"
	"codedispatch-preview/internal/handler"
	"codedispatch-preview/internal/middleware"
	"codedispatch-preview/internal/service"

	"github.com/gin-gonic/gin"
)

// New builds and configures the Gin engine with global middlewares and routes.
func New(cfg *config.Config, logger *slog.Logger, app *service.App) *gin.Engine {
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
		api := handler.NewAPIHandler(app)
		v1.GET("/inbox", api.Inbox)
		v1.GET("/issues", api.ListIssues)
		v1.GET("/issues/:issueId", api.GetIssue)
		v1.POST("/issues/import", api.ImportIssue)
		v1.GET("/repos", api.ListRepositories)
		v1.POST("/repos", api.RegisterRepository)
		v1.GET("/runs", api.Runs)
		v1.GET("/settings", api.Settings)
	}

	return r
}
