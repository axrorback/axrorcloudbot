// Package app wires the services together. The binaries and the integration
// tests share it, so tests run against the real composition.
package app

import (
	"context"
	"fmt"
	"net/http"

	"github.com/jackc/pgx/v5/pgxpool"
	"github.com/redis/go-redis/v9"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/config"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/handlers"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/identity"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/middleware"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/repositories"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/routes"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/services"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/storage"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/ratelimit"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/signer"
)

type App struct {
	Config config.Config
	Pool   *pgxpool.Pool
	Redis  *redis.Client
	Store  *repositories.Store
}

// Connect opens the shared resources and fails when one is unreachable.
func Connect(ctx context.Context, cfg config.Config) (*App, error) {
	pool, err := repositories.Connect(ctx, cfg.Database)
	if err != nil {
		return nil, err
	}
	rdb := redis.NewClient(&redis.Options{Addr: cfg.Redis.Addr(), Password: cfg.Redis.Password})
	if err := rdb.Ping(ctx).Err(); err != nil {
		pool.Close()
		return nil, fmt.Errorf("connect to redis: %w", err)
	}
	return &App{Config: cfg, Pool: pool, Redis: rdb, Store: repositories.NewStore(pool)}, nil
}

func (a *App) Close() {
	a.Pool.Close()
	_ = a.Redis.Close()
}

// Handler builds the HTTP API.
func (a *App) Handler() (http.Handler, error) {
	files, err := storage.New(a.Config.Media)
	if err != nil {
		return nil, fmt.Errorf("open media storage: %w", err)
	}
	users := identity.New(a.Config.IdentityURL, a.Config.IdentityToken, a.Redis)
	sign := signer.New(a.Config.MediaSigningKey, a.Config.Media.URLLifetime)
	articles := services.NewArticles(a.Store, users, sign, a.Config.MediaSigningKey)
	health := services.HealthConfig{
		BotHealthURL: a.Config.BotHealthURL, BackupEnabled: a.Config.BackupEnabled, BackupStatusPath: a.Config.BackupStatusPath,
	}
	if a.Config.Media.Storage == "local" {
		health.MediaRoot = a.Config.Media.Root
	}
	h := &handlers.Handlers{
		Articles:  articles,
		Media:     services.NewMedia(a.Store, files, sign, a.Config.Media),
		Tickets:   services.NewTickets(a.Store, users, files, a.Config.Media.MaxAttachmentBytes),
		Content:   services.NewContent(a.Store, articles, sign),
		Dashboard: services.NewDashboard(a.Store, users),
		Health:    services.NewHealth(a.Store, a.Redis, users, files, health),
	}
	return routes.New(a.Config, h, middleware.NewAuthenticator(a.Config.JWTSecret, a.Redis), ratelimit.New(a.Redis)), nil
}
