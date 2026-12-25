// Package logging configures structured JSON logs. Errors are additionally kept
// as system events, which administrators see on the System Health page.
package logging

import (
	"context"
	"log/slog"
	"os"
	"time"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
)

type requestIDKey struct{}

func WithRequestID(ctx context.Context, id string) context.Context {
	return context.WithValue(ctx, requestIDKey{}, id)
}

func RequestID(ctx context.Context) string {
	id, _ := ctx.Value(requestIDKey{}).(string)
	return id
}

// Setup installs the default logger. service names the process in every line.
func Setup(level, service string) *Recorder {
	var l slog.Level
	switch level {
	case "debug":
		l = slog.LevelDebug
	case "warning":
		l = slog.LevelWarn
	case "error":
		l = slog.LevelError
	}
	rec := &Recorder{source: service, events: make(chan models.SystemEvent, 256)}
	base := slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{Level: l})
	slog.SetDefault(slog.New(&handler{Handler: base, rec: rec}).With("service", service))
	return rec
}

type handler struct {
	slog.Handler
	rec *Recorder
}

func (h *handler) Handle(ctx context.Context, r slog.Record) error {
	id := RequestID(ctx)
	if id != "" {
		r.AddAttrs(slog.String("request_id", id))
	}
	if r.Level >= slog.LevelError {
		h.rec.add(r, id)
	}
	return h.Handler.Handle(ctx, r)
}

func (h *handler) WithAttrs(attrs []slog.Attr) slog.Handler {
	return &handler{Handler: h.Handler.WithAttrs(attrs), rec: h.rec}
}

func (h *handler) WithGroup(name string) slog.Handler {
	return &handler{Handler: h.Handler.WithGroup(name), rec: h.rec}
}

// Recorder stores error records without slowing down the code that logs them.
type Recorder struct {
	source string
	events chan models.SystemEvent
}

func (r *Recorder) add(record slog.Record, requestID string) {
	event := models.SystemEvent{Level: "error", Source: r.source, Message: record.Message, CreatedAt: record.Time}
	event.Metadata = map[string]any{"request_id": requestID}
	record.Attrs(func(a slog.Attr) bool {
		if a.Key == "path" || a.Key == "route" {
			event.Metadata[a.Key] = a.Value.String()
		}
		return true
	})
	select {
	case r.events <- event:
	default: // full: the line is still in the log
	}
}

type EventStore interface {
	AddEvent(ctx context.Context, e models.SystemEvent) error
}

// Run writes recorded events until ctx ends.
func (r *Recorder) Run(ctx context.Context, store EventStore) {
	for {
		select {
		case <-ctx.Done():
			return
		case event := <-r.events:
			write, cancel := context.WithTimeout(ctx, 5*time.Second)
			if err := store.AddEvent(write, event); err != nil {
				slog.WarnContext(ctx, "could not store a system event", "error", err)
			}
			cancel()
		}
	}
}
