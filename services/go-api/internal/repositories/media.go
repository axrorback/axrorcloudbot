package repositories

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
)

type Media struct{ db querier }

const mediaColumns = `m.id, m.kind, m.storage_key, m.original_name, m.mime_type, m.size_bytes, m.width, m.height,
	m.uploaded_by, m.created_at,
	EXISTS (SELECT 1 FROM article_media x WHERE x.media_id = m.id) OR EXISTS (SELECT 1 FROM articles x WHERE x.cover_media_id = m.id)
	OR EXISTS (SELECT 1 FROM projects x WHERE x.image_media_id = m.id) OR EXISTS (SELECT 1 FROM site_profile x WHERE x.avatar_media_id = m.id)`

func scanMedia(row pgx.CollectableRow) (m models.Media, err error) {
	err = row.Scan(&m.ID, &m.Kind, &m.StorageKey, &m.OriginalName, &m.MIMEType, &m.SizeBytes, &m.Width, &m.Height,
		&m.UploadedBy, &m.CreatedAt, &m.InUse)
	return m, err
}

func (r Media) Create(ctx context.Context, m models.Media) error {
	_, err := r.db.Exec(ctx, `INSERT INTO media (id, kind, storage_key, original_name, mime_type, size_bytes, width, height, uploaded_by)
		VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
		m.ID, m.Kind, m.StorageKey, m.OriginalName, m.MIMEType, m.SizeBytes, m.Width, m.Height, m.UploadedBy)
	return translate(err, "File")
}

func (r Media) ByID(ctx context.Context, id uuid.UUID) (models.Media, error) {
	rows, err := r.db.Query(ctx, "SELECT "+mediaColumns+" FROM media m WHERE m.id=$1", id)
	if err != nil {
		return models.Media{}, translate(err, "File")
	}
	m, err := pgx.CollectExactlyOneRow(rows, scanMedia)
	return m, translate(err, "File")
}

func (r Media) List(ctx context.Context, q models.MediaQuery) ([]models.Media, int64, error) {
	var f filter
	if q.Kind != "" {
		f.add("m.kind = ?", q.Kind)
	}
	if q.Search != "" {
		f.add("m.original_name ILIKE ?", likePattern(q.Search))
	}
	var total int64
	if err := r.db.QueryRow(ctx, "SELECT count(*) FROM media m"+f.where(), f.args...).Scan(&total); err != nil {
		return nil, 0, translate(err, "File")
	}
	rows, err := r.db.Query(ctx, "SELECT "+mediaColumns+" FROM media m"+f.where()+
		" ORDER BY m.created_at DESC, m.id LIMIT "+f.arg(q.Limit())+" OFFSET "+f.arg(q.Offset()), f.args...)
	if err != nil {
		return nil, 0, translate(err, "File")
	}
	items, err := pgx.CollectRows(rows, scanMedia)
	return items, total, translate(err, "File")
}

// Delete fails with a conflict while anything still refers to the file.
func (r Media) Delete(ctx context.Context, id uuid.UUID) (storageKey string, err error) {
	err = r.db.QueryRow(ctx, "DELETE FROM media WHERE id=$1 RETURNING storage_key", id).Scan(&storageKey)
	return storageKey, translate(err, "File")
}
