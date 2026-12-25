// Package workers runs the periodic and stream-driven background jobs.
package workers

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"log/slog"
	"strings"
	"sync"
	"time"

	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/repositories"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/services"
)

const (
	NotificationStream = "platform:notifications"
	EventStream        = "platform:events"
	eventGroup         = "platform-worker"
	streamLimit        = 10_000
)

type Worker struct {
	Store    *repositories.Store
	Redis    *redis.Client
	Consumer string // unique per process
}

// Run blocks until ctx ends and every job has stopped.
func (w *Worker) Run(ctx context.Context) {
	jobs := []struct {
		name  string
		every time.Duration
		run   func(context.Context) error
	}{
		{"heartbeat", 15 * time.Second, w.Heartbeat},
		{"publish scheduled articles", 20 * time.Second, w.PublishDue},
		{"relay notifications", time.Second, w.RelayNotifications},
		{"ingest events", 0, w.IngestEvents}, // blocks on the stream itself
		{"prune logs", 6 * time.Hour, w.Prune},
	}
	var wg sync.WaitGroup
	for _, job := range jobs {
		wg.Go(func() { loop(ctx, job.name, job.every, job.run) })
	}
	wg.Wait()
}

func loop(ctx context.Context, name string, every time.Duration, run func(context.Context) error) {
	failures := 0
	for {
		wait := every
		if err := guarded(ctx, run); err != nil && ctx.Err() == nil {
			failures++
			// One event per outage: report the first failure, then back off quietly.
			level := slog.LevelError
			if failures > 1 {
				level = slog.LevelWarn
			}
			slog.Log(ctx, level, "background job failed", "job", name, "failures", failures, "error", err)
			wait = max(every, min(time.Duration(failures)*2*time.Second, time.Minute))
		} else {
			failures = 0
		}
		select {
		case <-ctx.Done():
			return
		case <-time.After(wait):
		}
	}
}

func guarded(ctx context.Context, run func(context.Context) error) (err error) {
	defer func() {
		if r := recover(); r != nil {
			err = fmt.Errorf("panic: %v", r)
		}
	}()
	return run(ctx)
}

func (w *Worker) Heartbeat(ctx context.Context) error {
	return w.Redis.Set(ctx, services.HeartbeatPlatformWorker, time.Now().Unix(), time.Minute).Err()
}

func (w *Worker) PublishDue(ctx context.Context) error {
	return w.Store.InTx(ctx, func(tx *repositories.Store) error {
		published, err := tx.Articles.PublishDue(ctx)
		if err != nil {
			return err
		}
		for _, a := range published {
			slog.InfoContext(ctx, "scheduled article published", "slug", a.Slug)
			if err := tx.Activity.Add(ctx, models.Activity{
				ActorName: "Scheduler", Action: "article.published", ResourceType: "article", ResourceID: a.Slug,
				Metadata: map[string]any{"title": a.Title, "scheduled": true},
			}); err != nil {
				return err
			}
		}
		return nil
	})
}

// RelayNotifications hands the outbox to the bot. A failed commit sends a batch
// again; the bot drops ids it has already delivered.
func (w *Worker) RelayNotifications(ctx context.Context) error {
	for {
		n := 0
		err := w.Store.InTx(ctx, func(tx *repositories.Store) error {
			batch, err := tx.Outbox.Take(ctx, 100)
			if err != nil || len(batch) == 0 {
				return err
			}
			n = len(batch)
			pipe := w.Redis.Pipeline()
			for _, payload := range batch {
				pipe.XAdd(ctx, &redis.XAddArgs{
					Stream: NotificationStream, MaxLen: streamLimit, Approx: true, Values: map[string]any{"data": payload},
				})
			}
			_, err = pipe.Exec(ctx)
			return err
		})
		if err != nil || n == 0 {
			return err
		}
	}
}

type event struct {
	ID           uuid.UUID      `json:"id"`
	Kind         string         `json:"kind"`
	OccurredAt   time.Time      `json:"occurred_at"`
	ActorID      *uuid.UUID     `json:"actor_id"`
	ActorName    string         `json:"actor_name"`
	Action       string         `json:"action"`
	ResourceType string         `json:"resource_type"`
	ResourceID   string         `json:"resource_id"`
	IP           string         `json:"ip"`
	Level        string         `json:"level"`
	Source       string         `json:"source"`
	Message      string         `json:"message"`
	Metadata     map[string]any `json:"metadata"`
}

// IngestEvents stores audit and system events of the other services.
func (w *Worker) IngestEvents(ctx context.Context) error {
	err := w.Redis.XGroupCreateMkStream(ctx, EventStream, eventGroup, "0").Err()
	if err != nil && !strings.HasPrefix(err.Error(), "BUSYGROUP") {
		return err
	}
	// Events that a crashed process read but never acknowledged.
	claimed, _, err := w.Redis.XAutoClaim(ctx, &redis.XAutoClaimArgs{
		Stream: EventStream, Group: eventGroup, Consumer: w.Consumer, MinIdle: time.Minute, Start: "0", Count: 100,
	}).Result()
	if err != nil {
		return err
	}
	if err := w.store(ctx, claimed); err != nil {
		return err
	}
	streams, err := w.Redis.XReadGroup(ctx, &redis.XReadGroupArgs{
		Group: eventGroup, Consumer: w.Consumer, Streams: []string{EventStream, ">"}, Count: 100, Block: 5 * time.Second,
	}).Result()
	if errors.Is(err, redis.Nil) {
		return nil
	}
	if err != nil {
		return err
	}
	return w.store(ctx, streams[0].Messages)
}

func (w *Worker) store(ctx context.Context, messages []redis.XMessage) error {
	for _, m := range messages {
		text, _ := m.Values["data"].(string)
		var e event
		if err := json.Unmarshal([]byte(text), &e); err != nil || e.ID == uuid.Nil {
			slog.WarnContext(ctx, "dropping a malformed event", "message", m.ID)
		} else if err := w.storeOne(ctx, e); err != nil {
			return err
		}
		if err := w.Redis.XAck(ctx, EventStream, eventGroup, m.ID).Err(); err != nil {
			return err
		}
	}
	return nil
}

func (w *Worker) storeOne(ctx context.Context, e event) error {
	switch e.Kind {
	case "audit":
		return w.Store.Activity.Add(ctx, models.Activity{
			ID: e.ID, ActorID: e.ActorID, ActorName: e.ActorName, Action: e.Action, ResourceType: e.ResourceType,
			ResourceID: e.ResourceID, IP: &e.IP, Metadata: e.Metadata, CreatedAt: e.OccurredAt,
		})
	case "system":
		if e.Level != "info" && e.Level != "warning" {
			e.Level = "error"
		}
		return w.Store.Activity.AddEvent(ctx, models.SystemEvent{
			ID: e.ID, Level: e.Level, Source: e.Source, Message: e.Message, Metadata: e.Metadata, CreatedAt: e.OccurredAt,
		})
	}
	slog.WarnContext(ctx, "dropping an event of unknown kind", "kind", e.Kind)
	return nil
}

func (w *Worker) Prune(ctx context.Context) error {
	n, err := w.Store.Activity.Prune(ctx)
	if n > 0 {
		slog.InfoContext(ctx, "old log entries removed", "count", n)
	}
	return err
}
