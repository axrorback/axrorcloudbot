package repositories

import (
	"context"
	"encoding/json"
	"errors"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
)

// Content holds the "about me" document and the links.
type Content struct{ db querier }

func collectAll[T any](ctx context.Context, db querier, fn pgx.RowToFunc[T], sql string, args ...any) ([]T, error) {
	rows, err := db.Query(ctx, sql, args...)
	if err != nil {
		return nil, translate(err, "Content")
	}
	items, err := pgx.CollectRows(rows, fn)
	if items == nil {
		items = []T{}
	}
	return items, translate(err, "Content")
}

func (r Content) Profile(ctx context.Context) (p models.Profile, err error) {
	err = r.db.QueryRow(ctx, `SELECT full_name, headline, bio_html, avatar_media_id, location, email, telegram_username,
		website, updated_at FROM site_profile`).Scan(&p.FullName, &p.Headline, &p.BioHTML, &p.AvatarMediaID, &p.Location,
		&p.Email, &p.TelegramUsername, &p.Website, &p.UpdatedAt)
	if err != nil {
		return p, translate(err, "Profile")
	}
	if p.Experiences, err = collectAll(ctx, r.db, pgx.RowToStructByPos[models.Experience], `SELECT id, company, title, location,
		url, started_on::text, ended_on::text, description FROM experiences ORDER BY position`); err != nil {
		return p, err
	}
	if p.Education, err = collectAll(ctx, r.db, pgx.RowToStructByPos[models.Education], `SELECT id, institution, degree, field,
		start_year, end_year, description FROM education ORDER BY position`); err != nil {
		return p, err
	}
	if p.Skills, err = collectAll(ctx, r.db, pgx.RowToStructByPos[models.Skill],
		"SELECT id, name, kind, level FROM skills ORDER BY position"); err != nil {
		return p, err
	}
	p.Projects, err = r.Projects(ctx, false, 1000)
	return p, err
}

// Projects lists projects. With featuredFirst the featured ones come first.
func (r Content) Projects(ctx context.Context, featuredFirst bool, limit int) ([]models.Project, error) {
	return collectAll(ctx, r.db, pgx.RowToStructByPos[models.Project], `SELECT id, title, summary, url, repo_url, technologies,
		image_media_id, '', featured FROM projects ORDER BY ($1 AND featured) DESC, position LIMIT $2`, featuredFirst, limit)
}

// SaveProfile replaces the whole document. Rows keep their id, so created_at of
// projects survives an edit.
func (r Content) SaveProfile(ctx context.Context, p models.Profile) error {
	b := &pgx.Batch{}
	b.Queue(`UPDATE site_profile SET full_name=$1, headline=$2, bio_html=$3, avatar_media_id=$4, location=$5, email=$6,
		telegram_username=$7, website=$8, updated_at=now()`, p.FullName, p.Headline, p.BioHTML, p.AvatarMediaID, p.Location,
		p.Email, p.TelegramUsername, p.Website)

	b.Queue("DELETE FROM experiences")
	for i, e := range p.Experiences {
		b.Queue(`INSERT INTO experiences (id, position, company, title, location, url, started_on, ended_on, description)
			VALUES ($1,$2,$3,$4,$5,$6,$7::text::date,$8::text::date,$9)`, orNew(e.ID), i, e.Company, e.Title, e.Location, e.URL, e.StartedOn, e.EndedOn, e.Description)
	}
	b.Queue("DELETE FROM education")
	for i, e := range p.Education {
		b.Queue(`INSERT INTO education (id, position, institution, degree, field, start_year, end_year, description)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`, orNew(e.ID), i, e.Institution, e.Degree, e.Field, e.StartYear, e.EndYear, e.Description)
	}
	b.Queue("DELETE FROM skills")
	for i, s := range p.Skills {
		b.Queue("INSERT INTO skills (id, position, name, kind, level) VALUES ($1,$2,$3,$4,$5)", orNew(s.ID), i, s.Name, s.Kind, s.Level)
	}
	keep := make([]uuid.UUID, len(p.Projects))
	for i := range p.Projects {
		keep[i] = orNew(p.Projects[i].ID)
	}
	b.Queue("DELETE FROM projects WHERE NOT (id = ANY($1))", keep)
	for i, x := range p.Projects {
		if x.Technologies == nil {
			x.Technologies = []string{}
		}
		b.Queue(`INSERT INTO projects (id, position, title, summary, url, repo_url, technologies, image_media_id, featured)
			VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) ON CONFLICT (id) DO UPDATE SET position=$2, title=$3, summary=$4, url=$5,
			repo_url=$6, technologies=$7, image_media_id=$8, featured=$9`, keep[i], i, x.Title, x.Summary, x.URL, x.RepoURL,
			x.Technologies, x.ImageMediaID, x.Featured)
	}
	return translate(r.db.SendBatch(ctx, b).Close(), "Profile")
}

func (r Content) Links(ctx context.Context) ([]models.Link, error) {
	return collectAll(ctx, r.db, pgx.RowToStructByPos[models.Link], "SELECT id, title, url, kind, description FROM links ORDER BY position")
}

func (r Content) SaveLinks(ctx context.Context, links []models.Link) error {
	b := &pgx.Batch{}
	keep := make([]uuid.UUID, len(links))
	for i := range links {
		keep[i] = orNew(links[i].ID)
	}
	b.Queue("DELETE FROM links WHERE NOT (id = ANY($1))", keep)
	for i, l := range links {
		b.Queue(`INSERT INTO links (id, position, title, url, kind, description) VALUES ($1,$2,$3,$4,$5,$6)
			ON CONFLICT (id) DO UPDATE SET position=$2, title=$3, url=$4, kind=$5, description=$6`, keep[i], i, l.Title, l.URL, l.Kind, l.Description)
	}
	return translate(r.db.SendBatch(ctx, b).Close(), "Links")
}

// Updates merges the newest articles, projects and links.
func (r Content) Updates(ctx context.Context, limit int) ([]models.Update, error) {
	return collectAll(ctx, r.db, pgx.RowToStructByPos[models.Update], `
		(SELECT 'article', title, slug, '', published_at AS at FROM articles a WHERE `+listed+` ORDER BY published_at DESC LIMIT $1)
		UNION ALL (SELECT 'project', title, '', url, created_at FROM projects ORDER BY created_at DESC LIMIT $1)
		UNION ALL (SELECT 'link', title, '', url, created_at FROM links ORDER BY created_at DESC LIMIT $1)
		ORDER BY at DESC LIMIT $1`, limit)
}

func orNew(id uuid.UUID) uuid.UUID {
	if id == uuid.Nil {
		return uuid.Must(uuid.NewV7())
	}
	return id
}

// Settings stores the runtime options as one validated JSON document.
type Settings struct{ db querier }

const settingsKey = "content_protection"

func (r Settings) Get(ctx context.Context) (models.Settings, error) {
	settings := models.DefaultSettings()
	var raw []byte
	err := r.db.QueryRow(ctx, "SELECT value FROM settings WHERE key=$1", settingsKey).Scan(&raw)
	if errors.Is(err, pgx.ErrNoRows) {
		return settings, nil
	}
	if err != nil {
		return settings, translate(err, "Settings")
	}
	return settings, json.Unmarshal(raw, &settings)
}

func (r Settings) Save(ctx context.Context, s models.Settings, actor uuid.UUID) error {
	_, err := r.db.Exec(ctx, `INSERT INTO settings (key, value, updated_by) VALUES ($1,$2,$3)
		ON CONFLICT (key) DO UPDATE SET value=$2, updated_by=$3, updated_at=now()`, settingsKey, s, actor)
	return translate(err, "Settings")
}
