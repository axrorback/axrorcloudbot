package repositories

import (
	"context"
	"time"

	"github.com/jackc/pgx/v5"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
)

type Stats struct{ db querier }

func nullTime(t time.Time) *time.Time {
	if t.IsZero() {
		return nil
	}
	return &t
}

func (r Stats) Articles(ctx context.Context, days int) (s models.ArticleStats, err error) {
	err = r.db.QueryRow(ctx, `SELECT count(*), count(*) FILTER (WHERE status='published'), count(*) FILTER (WHERE status='draft'),
			count(*) FILTER (WHERE status='scheduled'), coalesce(sum(view_count), 0)::bigint,
			(SELECT count(*) FROM article_views WHERE day > (now() AT TIME ZONE 'utc')::date - $1::int)
		FROM articles`, days).Scan(&s.Total, &s.Published, &s.Draft, &s.Scheduled, &s.Views, &s.ViewsInRef)
	return s, translate(err, "Statistics")
}

func (r Stats) Tickets(ctx context.Context) (models.TicketStats, error) {
	s := models.TicketStats{ByStatus: map[string]int64{}}
	rows, err := r.db.Query(ctx, "SELECT status, count(*) FROM tickets GROUP BY status")
	if err != nil {
		return s, translate(err, "Statistics")
	}
	var status string
	var n int64
	_, err = pgx.ForEachRow(rows, []any{&status, &n}, func() error {
		s.ByStatus[status] = n
		s.Total += n
		switch status {
		case models.TicketNew:
			s.New = n
		case models.TicketAnswered:
			s.Answered = n
		case models.TicketInReview, models.TicketInProgress, models.TicketWaiting:
			s.Pending += n
		}
		return nil
	})
	return s, translate(err, "Statistics")
}

// ViewsPerDay and TicketsPerDay include days without activity.
func (r Stats) ViewsPerDay(ctx context.Context, days int) ([]models.DayCount, error) {
	return collectAll(ctx, r.db, pgx.RowToStructByPos[models.DayCount], `SELECT d::date::text, count(v.day)
		FROM generate_series((now() AT TIME ZONE 'utc')::date - ($1::int - 1), (now() AT TIME ZONE 'utc')::date, interval '1 day') d
		LEFT JOIN article_views v ON v.day = d::date GROUP BY d ORDER BY d`, days)
}

func (r Stats) TicketsPerDay(ctx context.Context, days int) ([]models.DayCount, error) {
	return collectAll(ctx, r.db, pgx.RowToStructByPos[models.DayCount], `SELECT d::date::text, count(t.id)
		FROM generate_series((now() AT TIME ZONE 'utc')::date - ($1::int - 1), (now() AT TIME ZONE 'utc')::date, interval '1 day') d
		LEFT JOIN tickets t ON (t.created_at AT TIME ZONE 'utc')::date = d::date GROUP BY d ORDER BY d`, days)
}

func (r Stats) Popular(ctx context.Context, days, limit int) ([]models.PopularArticle, error) {
	return collectAll(ctx, r.db, pgx.RowToStructByPos[models.PopularArticle], `SELECT a.id, a.title, a.slug, count(*)
		FROM article_views v JOIN articles a ON a.id = v.article_id WHERE v.day > (now() AT TIME ZONE 'utc')::date - $1::int
		GROUP BY a.id ORDER BY count(*) DESC, a.title LIMIT $2`, days, limit)
}

func (r Stats) DatabaseSize(ctx context.Context) (size int64, err error) {
	err = r.db.QueryRow(ctx, "SELECT pg_database_size(current_database())").Scan(&size)
	return size, translate(err, "Statistics")
}
