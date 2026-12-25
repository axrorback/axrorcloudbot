// Command worker runs the background jobs of the platform.
package main

import (
	"context"
	"fmt"
	"log/slog"
	"os"
	"os/signal"
	"syscall"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/app"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/config"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/logging"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/workers"
)

func main() {
	if err := run(); err != nil {
		fmt.Fprintln(os.Stderr, err)
		os.Exit(1)
	}
}

func run() error {
	cfg, err := config.Load()
	if err != nil {
		return fmt.Errorf("invalid configuration:\n%w", err)
	}
	ctx, stop := signal.NotifyContext(context.Background(), syscall.SIGINT, syscall.SIGTERM)
	defer stop()
	events := logging.Setup(cfg.LogLevel, "platform-worker")

	a, err := app.Connect(ctx, cfg)
	if err != nil {
		return err
	}
	defer a.Close()
	go events.Run(ctx, a.Store.Activity)

	host, err := os.Hostname()
	if err != nil {
		host = "worker"
	}
	slog.Info("worker started")
	(&workers.Worker{Store: a.Store, Redis: a.Redis, Consumer: host}).Run(ctx)
	slog.Info("worker stopped")
	return nil
}
