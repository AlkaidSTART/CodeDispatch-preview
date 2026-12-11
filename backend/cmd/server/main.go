package main

import (
	"context"
	"database/sql"
	"errors"
	"log/slog"
	"net/http"
	"os"
	"os/signal"
	"syscall"
	"time"

	"codedispatch-preview/internal/auth"
	"codedispatch-preview/internal/config"
	"codedispatch-preview/internal/repository"
	"codedispatch-preview/internal/router"
	"codedispatch-preview/internal/service"

	_ "github.com/jackc/pgx/v5/stdlib"
)

func main() {
	cfg := config.Load()
	logger := newLogger(cfg.Server.Mode)
	if cfg.Database.DSN == "" {
		logger.Error("DATABASE_DSN is required")
		os.Exit(1)
	}
	if _, err := auth.EncryptionKey(cfg.Auth.EncryptionKey); err != nil {
		logger.Error("invalid token encryption key", "error", err)
		os.Exit(1)
	}
	db, err := sql.Open("pgx", cfg.Database.DSN)
	if err != nil {
		logger.Error("open database", "error", err)
		os.Exit(1)
	}
	defer db.Close()
	db.SetMaxOpenConns(20)
	db.SetMaxIdleConns(5)
	db.SetConnMaxLifetime(30 * time.Minute)
	startupCtx, startupCancel := context.WithTimeout(context.Background(), 30*time.Second)
	defer startupCancel()
	if err := db.PingContext(startupCtx); err != nil {
		logger.Error("connect database", "error", err)
		os.Exit(1)
	}
	if err := repository.Migrate(startupCtx, db); err != nil {
		logger.Error("migrate database", "error", err)
		os.Exit(1)
	}
	store := repository.NewPostgres(db, cfg.Auth.LegacyDataOwnerGitLabUserID)
	gitlab := service.NewGitLabClient(cfg.GitLab.BaseURL, cfg.GitLab.AdminToken)
	app := service.New(store, gitlab, cfg)
	syncCtx, syncCancel := context.WithCancel(context.Background())
	syncDone := make(chan struct{})
	go func() {
		defer close(syncDone)
		runIssueStateSync(syncCtx, app, logger, cfg.IssueSync.Interval, cfg.IssueSync.BatchSize)
	}()

	engine := router.New(cfg, logger, app)

	srv := &http.Server{
		Addr:              ":" + cfg.Server.Port,
		Handler:           engine,
		ReadTimeout:       cfg.Server.ReadTimeout,
		WriteTimeout:      cfg.Server.WriteTimeout,
		ReadHeaderTimeout: cfg.Server.ReadTimeout,
	}

	go func() {
		logger.Info("starting http server", "addr", srv.Addr, "mode", cfg.Server.Mode)
		if err := srv.ListenAndServe(); err != nil && !errors.Is(err, http.ErrServerClosed) {
			logger.Error("http server error", "error", err)
			os.Exit(1)
		}
	}()

	quit := make(chan os.Signal, 1)
	signal.Notify(quit, syscall.SIGINT, syscall.SIGTERM)
	sig := <-quit
	logger.Info("shutting down http server", "signal", sig.String())

	ctx, cancel := context.WithTimeout(context.Background(), cfg.Server.ShutdownTimeout)
	defer cancel()

	if err := srv.Shutdown(ctx); err != nil {
		logger.Error("server forced to shutdown", "error", err)
		os.Exit(1)
	}
	syncCancel()
	<-syncDone

	logger.Info("http server stopped cleanly")
}

func runIssueStateSync(ctx context.Context, app *service.App, logger *slog.Logger, interval time.Duration, batchSize int) {
	if interval <= 0 {
		interval = 10 * time.Minute
	}
	if batchSize < 1 || batchSize > 500 {
		batchSize = 50
	}
	ticker := time.NewTicker(interval)
	defer ticker.Stop()
	for {
		select {
		case <-ctx.Done():
			return
		case <-ticker.C:
			runCtx, cancel := context.WithTimeout(ctx, 5*time.Minute)
			result, err := app.SyncStaleIssueSourceStates(runCtx, batchSize)
			cancel()
			if err != nil {
				logger.Error("sync issue source states", "error", err)
				continue
			}
			if result.Checked > 0 {
				logger.Info("synced issue source states", "checked", result.Checked, "updated", result.Updated, "failed", result.Failed)
			}
		}
	}
}

func newLogger(mode string) *slog.Logger {
	if mode == "release" {
		return slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
			Level: slog.LevelInfo,
		}))
	}
	return slog.New(slog.NewTextHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelDebug,
	}))
}
