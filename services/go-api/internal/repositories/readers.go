package repositories

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
)

// Readers holds views, bookmarks and reading history.
type Readers struct{ db querier }

// AddView counts at most one view per visitor, article and day.
func (r Readers) AddView(ctx context.Context, article uuid.UUID, visitor string, user *uuid.UUID) error {
	_, err := r.db.Exec(ctx, `WITH added AS (
			INSERT INTO article_views (article_id, visitor, user_id) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING RETURNING 1)
		UPDATE articles SET view_count = view_count + 1 WHERE id = $1 AND EXISTS (SELECT 1 FROM added)`, article, visitor, user)
	return translate(err, "Article")
}

func (r Readers) AddBookmark(ctx context.Context, user, article uuid.UUID) error {
	_, err := r.db.Exec(ctx, "INSERT INTO bookmarks (user_id, article_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", user, article)
	return translate(err, "Article")
}

func (r Readers) RemoveBookmark(ctx context.Context, user, article uuid.UUID) error {
	_, err := r.db.Exec(ctx, "DELETE FROM bookmarks WHERE user_id=$1 AND article_id=$2", user, article)
	return translate(err, "Bookmark")
}

func (r Readers) Bookmarks(ctx context.Context, user uuid.UUID, page models.Page) ([]models.Article, int64, error) {
	var total int64
	err := r.db.QueryRow(ctx, `SELECT count(*) FROM bookmarks x JOIN articles a ON a.id = x.article_id
		WHERE x.user_id=$1 AND `+listed, user).Scan(&total)
	if err != nil {
		return nil, 0, translate(err, "Bookmark")
	}
	items, err := Articles(r).collect(ctx, `SELECT `+articleColumns+articleFrom+` JOIN bookmarks x ON x.article_id = a.id
		AND x.user_id = $1 WHERE `+listed+` ORDER BY x.created_at DESC, a.id LIMIT $2 OFFSET $3`, user, page.Limit(), page.Offset())
	return items, total, err
}

// SaveProgress never moves backwards, so opening an article again keeps the mark.
func (r Readers) SaveProgress(ctx context.Context, user, article uuid.UUID, progress int) error {
	_, err := r.db.Exec(ctx, `INSERT INTO reading_history (user_id, article_id, progress) VALUES ($1,$2,$3)
		ON CONFLICT (user_id, article_id) DO UPDATE
		SET progress = greatest(reading_history.progress, excluded.progress), last_read_at = now()`, user, article, progress)
	return translate(err, "Article")
}

type ReadArticle struct {
	Article    models.Article
	LastReadAt time.Time
}

func (r Readers) History(ctx context.Context, user uuid.UUID, page models.Page) ([]ReadArticle, int64, error) {
	var total int64
	err := r.db.QueryRow(ctx, `SELECT count(*) FROM reading_history x JOIN articles a ON a.id = x.article_id
		WHERE x.user_id=$1 AND `+listed, user).Scan(&total)
	if err != nil {
		return nil, 0, translate(err, "History")
	}
	articles, err := Articles(r).collect(ctx, `SELECT `+articleColumns+articleFrom+` JOIN reading_history x ON x.article_id = a.id
		AND x.user_id = $1 WHERE `+listed+` ORDER BY x.last_read_at DESC, a.id LIMIT $2 OFFSET $3`, user, page.Limit(), page.Offset())
	if err != nil || len(articles) == 0 {
		return nil, total, err
	}
	ids := make([]uuid.UUID, len(articles))
	for i, a := range articles {
		ids[i] = a.ID
	}
	rows, err := r.db.Query(ctx, "SELECT article_id, last_read_at FROM reading_history WHERE user_id=$1 AND article_id = ANY($2)", user, ids)
	if err != nil {
		return nil, 0, translate(err, "History")
	}
	times := map[uuid.UUID]time.Time{}
	var id uuid.UUID
	var at time.Time
	if _, err := pgx.ForEachRow(rows, []any{&id, &at}, func() error { times[id] = at; return nil }); err != nil {
		return nil, 0, translate(err, "History")
	}
	out := make([]ReadArticle, len(articles))
	for i, a := range articles {
		out[i] = ReadArticle{Article: a, LastReadAt: times[a.ID]}
	}
	return out, total, nil
}

func (r Readers) ClearHistory(ctx context.Context, user uuid.UUID) error {
	_, err := r.db.Exec(ctx, "DELETE FROM reading_history WHERE user_id=$1", user)
	return translate(err, "History")
}

func (r Readers) Summary(ctx context.Context, user uuid.UUID) (bookmarks, completed int64, last *time.Time, err error) {
	err = r.db.QueryRow(ctx, `SELECT (SELECT count(*) FROM bookmarks WHERE user_id=$1),
		count(*) FILTER (WHERE progress >= 90), max(last_read_at) FROM reading_history WHERE user_id=$1`, user).
		Scan(&bookmarks, &completed, &last)
	return bookmarks, completed, last, translate(err, "History")
}
