package services

import (
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"net/http"
	"os"
	"strconv"
	"sync"
	"time"

	"github.com/redis/go-redis/v9"
	"github.com/shirou/gopsutil/v4/cpu"
	"github.com/shirou/gopsutil/v4/disk"
	"github.com/shirou/gopsutil/v4/mem"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/repositories"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/storage"
)

const (
	probeTimeout    = 4 * time.Second
	heartbeatMaxAge = 45 * time.Second
	backupMaxAge    = 26 * time.Hour // daily, plus time to run
)

// Heartbeat keys. Each worker refreshes its own with the current Unix time.
const (
	HeartbeatPlatformWorker = "health:platform-worker"
	HeartbeatIdentityWorker = "health:identity-worker"
)

// Readiness is what the identity client offers to health checks.
type Readiness interface {
	Ready(ctx context.Context) error
}

type HealthConfig struct {
	BotHealthURL     string
	BackupEnabled    bool
	BackupStatusPath string
	MediaRoot        string // empty when media is not on a local disk
}

type Health struct {
	store    *repositories.Store
	rdb      redis.Cmdable
	identity Readiness
	files    storage.Storage
	cfg      HealthConfig
	http     *http.Client
	started  time.Time
	now      func() time.Time
}

func NewHealth(store *repositories.Store, rdb redis.Cmdable, identity Readiness, files storage.Storage, cfg HealthConfig) *Health {
	return &Health{
		store: store, rdb: rdb, identity: identity, files: files, cfg: cfg,
		http: &http.Client{Timeout: probeTimeout}, started: time.Now(), now: time.Now,
	}
}

// Ready says whether this process can serve requests.
func (s *Health) Ready(ctx context.Context) error {
	ctx, cancel := context.WithTimeout(ctx, probeTimeout)
	defer cancel()
	return errors.Join(s.store.Ping(ctx), s.rdb.Ping(ctx).Err())
}

func (s *Health) Report(ctx context.Context) (models.SystemHealth, error) {
	out := models.SystemHealth{CheckedAt: s.now().UTC(), UptimeSeconds: int64(s.now().Sub(s.started).Seconds())}
	backup, backupHealth := s.backup()
	out.Backup = backup

	probes := []struct {
		name string
		run  func(context.Context) error
	}{
		{"platform_api", func(context.Context) error { return nil }},
		{"identity_api", s.identity.Ready},
		{"postgresql", func(ctx context.Context) error { return reachable(s.store.Ping(ctx)) }},
		{"redis", func(ctx context.Context) error { return reachable(s.rdb.Ping(ctx).Err()) }},
		{"telegram_bot", s.bot},
		{"media_storage", s.files.Check},
		{"platform_worker", func(ctx context.Context) error { return s.heartbeat(ctx, HeartbeatPlatformWorker) }},
		{"identity_worker", func(ctx context.Context) error { return s.heartbeat(ctx, HeartbeatIdentityWorker) }},
	}
	out.Services = make([]models.ServiceHealth, len(probes), len(probes)+1)
	var wg sync.WaitGroup
	for i, p := range probes {
		wg.Go(func() {
			ctx, cancel := context.WithTimeout(ctx, probeTimeout)
			defer cancel()
			begin := time.Now()
			err := p.run(ctx)
			h := models.ServiceHealth{Name: p.name, Status: "ok", LatencyMS: time.Since(begin).Milliseconds()}
			if err != nil {
				h.Status, h.Detail = "error", err.Error()
			}
			out.Services[i] = h
		})
	}
	wg.Wait()
	out.Services = append(out.Services, backupHealth)

	s.resources(ctx, &out)
	var err error
	if out.DatabaseSizeBytes, err = s.store.Stats.DatabaseSize(ctx); err != nil {
		return out, err
	}
	if out.RecentErrors, _, err = s.store.Activity.Events(ctx, models.SystemEventFilter{Page: models.Page{Size: 10}, Level: "error"}); err != nil {
		return out, err
	}
	out.RecentEvents, _, err = s.store.Activity.Events(ctx, models.SystemEventFilter{Page: models.Page{Size: 10}})
	if out.RecentErrors == nil {
		out.RecentErrors = []models.SystemEvent{}
	}
	if out.RecentEvents == nil {
		out.RecentEvents = []models.SystemEvent{}
	}
	return out, err
}

// reachable hides driver messages, which contain addresses and user names.
func reachable(err error) error {
	if err != nil {
		return errors.New("not reachable")
	}
	return nil
}

func (s *Health) bot(ctx context.Context) error {
	if s.cfg.BotHealthURL == "" {
		return errors.New("BOT_HEALTH_URL is not set")
	}
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, s.cfg.BotHealthURL, nil)
	if err != nil {
		return err
	}
	res, err := s.http.Do(req)
	if err != nil {
		return errors.New("not reachable")
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("answered with status %d", res.StatusCode)
	}
	return nil
}

func (s *Health) heartbeat(ctx context.Context, key string) error {
	value, err := s.rdb.Get(ctx, key).Result()
	if errors.Is(err, redis.Nil) {
		return errors.New("no heartbeat")
	}
	if err != nil {
		return errors.New("redis is not reachable")
	}
	seconds, err := strconv.ParseInt(value, 10, 64)
	if err != nil {
		return errors.New("invalid heartbeat")
	}
	if age := s.now().Sub(time.Unix(seconds, 0)); age > heartbeatMaxAge {
		return fmt.Errorf("last heartbeat %d seconds ago", int(age.Seconds()))
	}
	return nil
}

// backup reads the status file that the backup service writes. The dumps
// themselves are on a volume this service cannot see.
func (s *Health) backup() (models.BackupStatus, models.ServiceHealth) {
	health := models.ServiceHealth{Name: "backup", Status: "ok"}
	status := models.BackupStatus{Enabled: s.cfg.BackupEnabled, State: "unknown"}
	if !s.cfg.BackupEnabled {
		health.Status, status.State = "disabled", "disabled"
		return status, health
	}
	data, err := os.ReadFile(s.cfg.BackupStatusPath)
	if err == nil {
		err = json.Unmarshal(data, &status)
	}
	switch {
	case err != nil:
		health.Status, health.Detail = "error", "no status reported yet"
	case status.State == "failed":
		health.Status, health.Detail = "error", "the last backup failed"
	case status.LastSuccessAt == nil:
		health.Status, health.Detail = "degraded", "no backup has finished yet"
	case s.now().Sub(*status.LastSuccessAt) > backupMaxAge:
		health.Status, health.Detail = "error", "the last good backup is older than a day"
	}
	return status, health
}

func (s *Health) resources(ctx context.Context, out *models.SystemHealth) {
	if v, err := mem.VirtualMemoryWithContext(ctx); err == nil {
		out.Memory = models.Usage{UsedBytes: v.Used, TotalBytes: v.Total, Percent: v.UsedPercent}
	}
	path := s.cfg.MediaRoot
	if path == "" {
		path = "/"
	}
	if d, err := disk.UsageWithContext(ctx, path); err == nil {
		out.Disk = models.Usage{UsedBytes: d.Used, TotalBytes: d.Total, Percent: d.UsedPercent}
	}
	if c, err := cpu.PercentWithContext(ctx, 200*time.Millisecond, false); err == nil && len(c) > 0 {
		out.CPUPercent = c[0]
	}
}
