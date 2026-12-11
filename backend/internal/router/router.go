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
		authAPI := handler.NewAuthHandler(app, cfg)
		providerAPI := handler.NewProviderAPI(app)
		v1.POST("/auth/register", middleware.CSRF(cfg.Auth.FrontendURL), authAPI.Register)
		v1.POST("/auth/login", middleware.CSRF(cfg.Auth.FrontendURL), authAPI.Login)
		v1.GET("/auth/:provider/callback", authAPI.Callback)
		protected := v1.Group("")
		protected.Use(middleware.RequireSession(app.Auth()), middleware.CSRF(cfg.Auth.FrontendURL))
		protected.GET("/auth/me", authAPI.Me)
		protected.POST("/auth/logout", authAPI.SignOut)
		protected.POST("/auth/:provider/start", authAPI.Start)
		protected.GET("/inbox", api.Inbox)
		protected.GET("/issues", api.ListIssues)
		protected.POST("/issues/refresh-state", api.RefreshIssueStates)
		protected.GET("/issues/:issueId", api.GetIssue)
		protected.GET("/issues/:issueId/source", providerAPI.GetIssueSourceDetail)
		protected.POST("/issues/:issueId/refresh-state", api.RefreshIssueState)
		protected.GET("/issues/:issueId/labels", providerAPI.GetIssueLabels)
		protected.PUT("/issues/:issueId/labels", providerAPI.UpdateIssueLabels)
		protected.PUT("/issues/:issueId/plan", api.SaveWorkflowLayout)
		protected.POST("/issues/import", providerAPI.ImportIssue)
		protected.GET("/repos", api.ListRepositories)
		protected.GET("/repos/candidates", providerAPI.ListRepositoryCandidates)
		protected.GET("/repos/:repoId", api.GetRepository)
		protected.GET("/repos/:repoId/issues", providerAPI.ListRepositoryIssues)
		protected.GET("/repos/:repoId/issues/:number", providerAPI.GetRepositoryIssueDetail)
		protected.GET("/repos/:repoId/pulls", providerAPI.ListRepositoryPullRequests)
		protected.GET("/repos/:repoId/pulls/:number", providerAPI.GetRepositoryPullRequestDetail)
		protected.POST("/repos/:repoId/issues/import", providerAPI.ImportRepositoryIssues)
		protected.POST("/repos", providerAPI.RegisterRepository)
		protected.POST("/repos/batch", providerAPI.RegisterRepositoriesBatch)
		protected.DELETE("/repos/:repoId", providerAPI.RemoveRepository)
		protected.DELETE("/auth/:provider", providerAPI.Disconnect)
		protected.GET("/runs", api.Runs)
		protected.GET("/settings", api.Settings)
		protected.GET("/llm/config", api.GetLLMGatewayConfig)
		protected.PUT("/llm/config", api.SaveLLMGatewayConfig)
		protected.POST("/llm/test", api.TestLLMGateway)
	}

	return r
}
