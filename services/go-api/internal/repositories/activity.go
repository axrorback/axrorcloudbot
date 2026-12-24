package repositories

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
)

// Activity holds the audit log and system events.
type Activity struct{ db querier }

// Add is idempotent on the id, because the event stream delivers at least once.
func (r Activity) Add(ctx context.Context, a models.Activity) error {
	if a.Metadata == nil {
		a.Metadata = map[string]any{}
	}
	if a.IP != nil && *a.IP == "" {
		a.IP = nil
	}
	_, err := r.db.Exec(ctx, `INSERT INTO activity_logs (id, actor_id, actor_name, action, resource_type, resource_id, ip, metadata, created_at)
		VALUES ($1,$2,$3,$4,$5,$6,$7::text::inet,$8,coalesce($9, now())) ON CONFLICT (id) DO NOTHING`,
		orNew(a.ID), a.ActorID, a.ActorName, a.Action, a.ResourceType, a.ResourceID, a.IP, a.Metadata, nullTime(a.CreatedAt))
	return translate(err, "Activity")
}

func (r Activity) List(ctx context.Context, q models.ActivityFilter) ([]models.Activity, int64, error) {
	var f filter
	if q.ActorID != "" {
		f.add("actor_id = ?::uuid", q.ActorID)
	}
	if q.Action != "" {
		f.add("starts_with(action, ?)", q.Action)
	}
	if q.From != "" {
		f.add("created_at >= ?::text::date", q.From)
	}
	if q.To != "" {
		f.add("created_at < ?::text::date + 1", q.To)
	}
	var total int64
	if err := r.db.QueryRow(ctx, "SELECT count(*) FROM activity_logs"+f.where(), f.args...).Scan(&total); err != nil {
		return nil, 0, translate(err, "Activity")
	}
	rows, err := r.db.Query(ctx, `SELECT id, actor_id, actor_name, action, resource_type, resource_id, host(ip), metadata, created_at
		FROM activity_logs`+f.where()+" ORDER BY created_at DESC, id LIMIT "+f.arg(q.Limit())+" OFFSET "+f.arg(q.Offset()), f.args...)
	if err != nil {
		return nil, 0, translate(err, "Activity")
	}
	items, err := pgx.CollectRows(rows, pgx.RowToStructByPos[models.Activity])
	return items, total, translate(err, "Activity")
}

func (r Activity) AddEvent(ctx context.Context, e models.SystemEvent) error {
	if e.Metadata == nil {
		e.Metadata = map[string]any{}
	}
	_, err := r.db.Exec(ctx, `INSERT INTO system_events (id, level, source, message, metadata, created_at)
		VALUES ($1,$2,$3,left($4, 1000),$5,coalesce($6, now())) ON CONFLICT (id) DO NOTHING`,
		orNew(e.ID), e.Level, e.Source, e.Message, e.Metadata, nullTime(e.CreatedAt))
	return translate(err, "Event")
}

func (r Activity) Events(ctx context.Context, q models.SystemEventFilter) ([]models.SystemEvent, int64, error) {
	var f filter
	if q.Level != "" {
		f.add("level = ?", q.Level)
	}
	var total int64
	if err := r.db.QueryRow(ctx, "SELECT count(*) FROM system_events"+f.where(), f.args...).Scan(&total); err != nil {
		return nil, 0, translate(err, "Event")
	}
	rows, err := r.db.Query(ctx, "SELECT id, level, source, message, metadata, created_at FROM system_events"+f.where()+
		" ORDER BY created_at DESC, id LIMIT "+f.arg(q.Limit())+" OFFSET "+f.arg(q.Offset()), f.args...)
	if err != nil {
		return nil, 0, translate(err, "Event")
	}
	items, err := pgx.CollectRows(rows, pgx.RowToStructByPos[models.SystemEvent])
	return items, total, translate(err, "Event")
}

// Prune removes system events older than 30 days and audit entries older than a year.
func (r Activity) Prune(ctx context.Context) (int64, error) {
	events, err := r.db.Exec(ctx, "DELETE FROM system_events WHERE created_at < now() - interval '30 days'")
	if err != nil {
		return 0, translate(err, "Event")
	}
	logs, err := r.db.Exec(ctx, "DELETE FROM activity_logs WHERE created_at < now() - interval '1 year'")
	return events.RowsAffected() + logs.RowsAffected(), translate(err, "Activity")
}

// Outbox holds notifications until the worker has handed them to Redis.
type Outbox struct{ db querier }

func (r Outbox) Add(ctx context.Context, n models.Notification) error {
	n.ID = uuid.Must(uuid.NewV7())
	_, err := r.db.Exec(ctx, "INSERT INTO notification_outbox (id, payload) VALUES ($1,$2)", n.ID, n)
	return translate(err, "Notification")
}

// Take removes a batch. Call it in a transaction that commits only after the
// batch was delivered.
func (r Outbox) Take(ctx context.Context, limit int) ([]string, error) {
	rows, err := r.db.Query(ctx, `WITH batch AS (SELECT id FROM notification_outbox ORDER BY created_at, id LIMIT $1 FOR UPDATE SKIP LOCKED),
			gone AS (DELETE FROM notification_outbox o USING batch b WHERE o.id = b.id RETURNING o.id, o.payload, o.created_at)
		SELECT payload::text FROM gone ORDER BY created_at, id`, limit)
	if err != nil {
		return nil, translate(err, "Notification")
	}
	items, err := pgx.CollectRows(rows, pgx.RowTo[string])
	return items, translate(err, "Notification")
}
