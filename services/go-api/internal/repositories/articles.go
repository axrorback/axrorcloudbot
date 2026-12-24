package repositories

import (
	"context"
	"time"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/apperr"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/richtext"
)

type Articles struct{ db querier }

// Tags come from a subquery and the category from a join, so a list of any
// length costs one query. $1 is always the reader (NULL when anonymous).
const articleColumns = `
	a.id, a.title, a.slug, a.excerpt, a.cover_media_id, a.author_id, a.status, a.visibility, a.featured, a.protected,
	a.price_amount::text, a.price_currency, a.reading_minutes, a.reading_override, a.seo_title, a.seo_description,
	a.seo_keywords, a.view_count, a.version, a.published_at, a.scheduled_at, a.created_at, a.updated_at,
	c.id, c.name, c.slug,
	(SELECT coalesce(jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name, 'slug', t.slug) ORDER BY t.name), '[]')
	   FROM article_tags at JOIN tags t ON t.id = at.tag_id WHERE at.article_id = a.id),
	EXISTS (SELECT 1 FROM bookmarks b WHERE b.article_id = a.id AND b.user_id = $1::uuid),
	coalesce((SELECT h.progress FROM reading_history h WHERE h.article_id = a.id AND h.user_id = $1::uuid), 0)`

const articleFrom = ` FROM articles a LEFT JOIN categories c ON c.id = a.category_id`

// readerTyped uses $1 without filtering. PostgreSQL rejects a query whose
// parameter appears nowhere, which would happen in count queries.
const readerTyped = `($1::uuid IS NULL OR true)`

// listed is the condition for appearing in public lists.
const listed = `a.status = 'published' AND a.visibility <> 'private'`

func scanArticle(row pgx.CollectableRow) (models.Article, error) {
	var a models.Article
	var amount, currency, catName, catSlug *string
	var catID *uuid.UUID
	err := row.Scan(&a.ID, &a.Title, &a.Slug, &a.Excerpt, &a.CoverMediaID, &a.AuthorID, &a.Status, &a.Visibility,
		&a.Featured, &a.Protected, &amount, &currency, &a.ReadingMinutes, &a.ReadingOverride, &a.SEOTitle,
		&a.SEODescription, &a.SEOKeywords, &a.ViewCount, &a.Version, &a.PublishedAt, &a.ScheduledAt, &a.CreatedAt,
		&a.UpdatedAt, &catID, &catName, &catSlug, &a.Tags, &a.Bookmarked, &a.Progress)
	if err != nil {
		return a, err
	}
	if amount != nil && currency != nil {
		a.Price = &models.Price{Amount: *amount, Currency: *currency}
	}
	if catID != nil {
		a.Category = &models.Term{ID: *catID, Name: *catName, Slug: *catSlug}
	}
	return a, nil
}

func (r Articles) collect(ctx context.Context, sql string, args ...any) ([]models.Article, error) {
	rows, err := r.db.Query(ctx, sql, args...)
	if err != nil {
		return nil, translate(err, "Article")
	}
	items, err := pgx.CollectRows(rows, scanArticle)
	return items, translate(err, "Article")
}

func (r Articles) one(ctx context.Context, condition string, args ...any) (models.Article, error) {
	rows, err := r.db.Query(ctx, "SELECT "+articleColumns+articleFrom+" WHERE "+condition, args...)
	if err != nil {
		return models.Article{}, translate(err, "Article")
	}
	a, err := pgx.CollectExactlyOneRow(rows, scanArticle)
	return a, translate(err, "Article")
}

// ListPublic returns published articles that may appear in lists.
func (r Articles) ListPublic(ctx context.Context, reader *uuid.UUID, q models.ArticleQuery) ([]models.Article, int64, error) {
	f := filter{args: []any{reader}, conditions: []string{readerTyped, listed}}
	if query := prefixQuery(q.Search); query != "" {
		// Anonymous visitors match the body only of articles they can read.
		n := f.arg(query)
		f.conditions = append(f.conditions, `(a.search_card @@ to_tsquery('simple', `+n+`) OR
			((a.visibility = 'public' OR $1::uuid IS NOT NULL) AND a.search_full @@ to_tsquery('simple', `+n+`)))`)
	}
	if q.Category != "" {
		f.add("c.slug = ?", q.Category)
	}
	if q.Tag != "" {
		f.add("EXISTS (SELECT 1 FROM article_tags at JOIN tags t ON t.id = at.tag_id WHERE at.article_id = a.id AND t.slug = ?)", q.Tag)
	}
	if q.Featured {
		f.conditions = append(f.conditions, "a.featured")
	}
	order := " ORDER BY a.published_at DESC, a.id DESC"
	if q.Sort == "popular" {
		order = " ORDER BY a.view_count DESC, a.published_at DESC, a.id DESC"
	}
	return r.page(ctx, f, order, q.Page)
}

func (r Articles) ListAdmin(ctx context.Context, q models.AdminArticleQuery) ([]models.Article, int64, error) {
	f := filter{args: []any{nil}, conditions: []string{readerTyped}}
	if query := prefixQuery(q.Search); query != "" {
		f.add("a.search_full @@ to_tsquery('simple', ?)", query)
	}
	if q.Status != "" {
		f.add("a.status = ?", q.Status)
	}
	if q.Visibility != "" {
		f.add("a.visibility = ?", q.Visibility)
	}
	if q.CategoryID != "" {
		f.add("a.category_id = ?::uuid", q.CategoryID)
	}
	if q.Featured != nil {
		f.add("a.featured = ?", *q.Featured)
	}
	return r.page(ctx, f, " ORDER BY a.updated_at DESC, a.id", q.Page)
}

func (r Articles) page(ctx context.Context, f filter, order string, page models.Page) ([]models.Article, int64, error) {
	var total int64
	if err := r.db.QueryRow(ctx, "SELECT count(*)"+articleFrom+f.where(), f.args...).Scan(&total); err != nil {
		return nil, 0, translate(err, "Article")
	}
	if total == 0 {
		return nil, 0, nil
	}
	sql := "SELECT " + articleColumns + articleFrom + f.where() + order +
		" LIMIT " + f.arg(page.Limit()) + " OFFSET " + f.arg(page.Offset())
	items, err := r.collect(ctx, sql, f.args...)
	return items, total, err
}

// PublishedBySlug finds an article that is published, whatever its visibility.
func (r Articles) PublishedBySlug(ctx context.Context, reader *uuid.UUID, slug string) (models.Article, error) {
	return r.one(ctx, "a.slug = $2 AND a.status = 'published'", reader, slug)
}

func (r Articles) PublishedByID(ctx context.Context, reader *uuid.UUID, id uuid.UUID) (models.Article, error) {
	return r.one(ctx, "a.id = $2 AND a.status = 'published'", reader, id)
}

func (r Articles) ByID(ctx context.Context, id uuid.UUID) (models.Article, error) {
	return r.one(ctx, "a.id = $2", nil, id)
}

// Body loads the text separately: callers first decide whether it may be read.
func (r Articles) Body(ctx context.Context, id uuid.UUID) (content string, toc []richtext.Heading, err error) {
	err = r.db.QueryRow(ctx, "SELECT content_html, toc FROM articles WHERE id = $1", id).Scan(&content, &toc)
	return content, toc, translate(err, "Article")
}

// Neighbours returns the previous (older) and next (newer) listed articles.
func (r Articles) Neighbours(ctx context.Context, a models.Article) (previous, next *models.ArticleLink, err error) {
	find := func(sql string) (*models.ArticleLink, error) {
		var link models.ArticleLink
		err := r.db.QueryRow(ctx, sql, a.PublishedAt, a.ID).Scan(&link.Title, &link.Slug)
		if err == pgx.ErrNoRows { //nolint:errorlint // pgx returns it unwrapped
			return nil, nil
		}
		return &link, err
	}
	if previous, err = find(`SELECT title, slug FROM articles a WHERE ` + listed + ` AND (published_at, id) < ($1, $2)
		ORDER BY published_at DESC, id DESC LIMIT 1`); err != nil {
		return nil, nil, translate(err, "Article")
	}
	next, err = find(`SELECT title, slug FROM articles a WHERE ` + listed + ` AND (published_at, id) > ($1, $2)
		ORDER BY published_at, id LIMIT 1`)
	return previous, next, translate(err, "Article")
}

// Related ranks by shared tags, then same category, then recency.
func (r Articles) Related(ctx context.Context, reader *uuid.UUID, id uuid.UUID, limit int) ([]models.Article, error) {
	return r.collect(ctx, `SELECT `+articleColumns+articleFrom+`
		JOIN LATERAL (
			SELECT (SELECT count(*) FROM article_tags x JOIN article_tags y USING (tag_id)
			         WHERE x.article_id = a.id AND y.article_id = $2) * 2
			     + (a.category_id IS NOT NULL AND a.category_id = (SELECT category_id FROM articles WHERE id = $2))::int AS score
		) s ON s.score > 0
		WHERE `+listed+` AND a.id <> $2
		ORDER BY s.score DESC, a.published_at DESC LIMIT $3`, reader, id, limit)
}

type ArticleValues struct {
	Input       models.ArticleInput
	Slug        string
	Document    richtext.Document
	ReadingTime int
	AuthorID    uuid.UUID
}

func (r Articles) Create(ctx context.Context, v ArticleValues) (uuid.UUID, error) {
	id := uuid.Must(uuid.NewV7())
	amount, currency := priceValues(v.Input.Price)
	_, err := r.db.Exec(ctx, `INSERT INTO articles (id, title, slug, excerpt, content_html, content_text, toc,
			cover_media_id, category_id, author_id, visibility, featured, protected, price_amount, price_currency,
			reading_minutes, reading_override, seo_title, seo_description, seo_keywords)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14::numeric,$15,$16,$17,$18,$19,$20)`,
		id, v.Input.Title, v.Slug, v.Input.Excerpt, v.Document.HTML, v.Document.Text, headings(v.Document),
		v.Input.CoverMediaID, v.Input.CategoryID, v.AuthorID, v.Input.Visibility, v.Input.Featured, v.Input.Protected,
		amount, currency, v.ReadingTime, v.Input.ReadingMinutes != nil, v.Input.SEO.Title, v.Input.SEO.Description,
		v.Input.SEO.Keywords)
	if err != nil {
		return uuid.Nil, translate(err, "Article")
	}
	return id, r.setRelations(ctx, id, v)
}

func (r Articles) Update(ctx context.Context, id uuid.UUID, v ArticleValues) error {
	amount, currency := priceValues(v.Input.Price)
	tag, err := r.db.Exec(ctx, `UPDATE articles SET title=$3, slug=$4, excerpt=$5, content_html=$6, content_text=$7, toc=$8,
			cover_media_id=$9, category_id=$10, visibility=$11, featured=$12, protected=$13, price_amount=$14::numeric,
			price_currency=$15, reading_minutes=$16, reading_override=$17, seo_title=$18, seo_description=$19,
			seo_keywords=$20, version=version+1, updated_at=now()
		WHERE id=$1 AND version=$2`,
		id, v.Input.Version, v.Input.Title, v.Slug, v.Input.Excerpt, v.Document.HTML, v.Document.Text, headings(v.Document),
		v.Input.CoverMediaID, v.Input.CategoryID, v.Input.Visibility, v.Input.Featured, v.Input.Protected, amount, currency,
		v.ReadingTime, v.Input.ReadingMinutes != nil, v.Input.SEO.Title, v.Input.SEO.Description, v.Input.SEO.Keywords)
	if err != nil {
		return translate(err, "Article")
	}
	if tag.RowsAffected() == 0 {
		return apperr.Conflict("The article was changed in another window. Reload it before saving.")
	}
	return r.setRelations(ctx, id, v)
}

func (r Articles) setRelations(ctx context.Context, id uuid.UUID, v ArticleValues) error {
	batch := &pgx.Batch{}
	batch.Queue("DELETE FROM article_tags WHERE article_id = $1", id)
	batch.Queue("INSERT INTO article_tags (article_id, tag_id) SELECT DISTINCT $1::uuid, unnest($2::uuid[])", id, nonNil(v.Input.TagIDs))
	batch.Queue("DELETE FROM article_media WHERE article_id = $1", id)
	batch.Queue("INSERT INTO article_media (article_id, media_id) SELECT DISTINCT $1::uuid, unnest($2::uuid[])", id, nonNil(v.Document.MediaIDs))
	return translate(r.db.SendBatch(ctx, batch).Close(), "Article")
}

func (r Articles) SlugTaken(ctx context.Context, slug string, except uuid.UUID) (bool, error) {
	var taken bool
	err := r.db.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM articles WHERE slug = $1 AND id <> $2)", slug, except).Scan(&taken)
	return taken, translate(err, "Article")
}

func (r Articles) Publish(ctx context.Context, id uuid.UUID) error {
	tag, err := r.db.Exec(ctx, `UPDATE articles SET status='published', published_at=coalesce(published_at, now()),
		scheduled_at=NULL, version=version+1, updated_at=now() WHERE id=$1`, id)
	return affected(tag, err, "Article")
}

func (r Articles) Unpublish(ctx context.Context, id uuid.UUID) error {
	tag, err := r.db.Exec(ctx, `UPDATE articles SET status='draft', scheduled_at=NULL, version=version+1,
		updated_at=now() WHERE id=$1`, id)
	return affected(tag, err, "Article")
}

func (r Articles) Schedule(ctx context.Context, id uuid.UUID, at time.Time) error {
	tag, err := r.db.Exec(ctx, `UPDATE articles SET status='scheduled', scheduled_at=$2, version=version+1,
		updated_at=now() WHERE id=$1`, id, at)
	return affected(tag, err, "Article")
}

func (r Articles) Delete(ctx context.Context, id uuid.UUID) error {
	tag, err := r.db.Exec(ctx, "DELETE FROM articles WHERE id=$1", id)
	return affected(tag, err, "Article")
}

// PublishDue publishes scheduled articles whose time has come.
func (r Articles) PublishDue(ctx context.Context) ([]models.ArticleLink, error) {
	rows, err := r.db.Query(ctx, `UPDATE articles SET status='published', published_at=scheduled_at, scheduled_at=NULL,
		version=version+1, updated_at=now() WHERE status='scheduled' AND scheduled_at <= now() RETURNING title, slug`)
	if err != nil {
		return nil, translate(err, "Article")
	}
	items, err := pgx.CollectRows(rows, pgx.RowToStructByPos[models.ArticleLink])
	return items, translate(err, "Article")
}

func priceValues(p *models.Price) (amount, currency *string) {
	if p == nil {
		return nil, nil
	}
	return &p.Amount, &p.Currency
}

func headings(d richtext.Document) []richtext.Heading {
	if d.Headings == nil {
		return []richtext.Heading{}
	}
	return d.Headings
}

func nonNil(ids []string) []string {
	if ids == nil {
		return []string{}
	}
	return ids
}
