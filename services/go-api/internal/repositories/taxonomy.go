package repositories

import (
	"context"

	"github.com/google/uuid"
	"github.com/jackc/pgx/v5"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
)

type Taxonomy struct{ db querier }

// Categories counts all articles for administrators, only listed ones otherwise.
func (r Taxonomy) Categories(ctx context.Context, admin bool) ([]models.Category, error) {
	rows, err := r.db.Query(ctx, `SELECT c.id, c.name, c.slug, c.description, c.position,
			count(a.id) FILTER (WHERE $1 OR (`+listed+`))
		FROM categories c LEFT JOIN articles a ON a.category_id = c.id GROUP BY c.id ORDER BY c.position, c.name`, admin)
	if err != nil {
		return nil, translate(err, "Category")
	}
	items, err := pgx.CollectRows(rows, pgx.RowToStructByPos[models.Category])
	return items, translate(err, "Category")
}

func (r Taxonomy) SaveCategory(ctx context.Context, id uuid.UUID, in models.CategoryInput, slug string) error {
	_, err := r.db.Exec(ctx, `INSERT INTO categories (id, name, slug, description, position) VALUES ($1,$2,$3,$4,$5)
		ON CONFLICT (id) DO UPDATE SET name=$2, slug=$3, description=$4, position=$5`, id, in.Name, slug, in.Description, in.Position)
	return translate(err, "Category")
}

func (r Taxonomy) CategoryExists(ctx context.Context, id uuid.UUID) (ok bool, err error) {
	err = r.db.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM categories WHERE id=$1)", id).Scan(&ok)
	return ok, translate(err, "Category")
}

func (r Taxonomy) DeleteCategory(ctx context.Context, id uuid.UUID) error {
	tag, err := r.db.Exec(ctx, "DELETE FROM categories WHERE id=$1", id)
	return affected(tag, err, "Category")
}

func (r Taxonomy) Tags(ctx context.Context, admin bool) ([]models.Tag, error) {
	rows, err := r.db.Query(ctx, `SELECT t.id, t.name, t.slug, count(a.id) FILTER (WHERE $1 OR (`+listed+`))
		FROM tags t LEFT JOIN article_tags at ON at.tag_id = t.id LEFT JOIN articles a ON a.id = at.article_id
		GROUP BY t.id ORDER BY t.name`, admin)
	if err != nil {
		return nil, translate(err, "Tag")
	}
	items, err := pgx.CollectRows(rows, pgx.RowToStructByPos[models.Tag])
	return items, translate(err, "Tag")
}

func (r Taxonomy) SaveTag(ctx context.Context, id uuid.UUID, name, slug string) error {
	_, err := r.db.Exec(ctx, `INSERT INTO tags (id, name, slug) VALUES ($1,$2,$3)
		ON CONFLICT (id) DO UPDATE SET name=$2, slug=$3`, id, name, slug)
	return translate(err, "Tag")
}

func (r Taxonomy) TagExists(ctx context.Context, id uuid.UUID) (ok bool, err error) {
	err = r.db.QueryRow(ctx, "SELECT EXISTS (SELECT 1 FROM tags WHERE id=$1)", id).Scan(&ok)
	return ok, translate(err, "Tag")
}

func (r Taxonomy) DeleteTag(ctx context.Context, id uuid.UUID) error {
	tag, err := r.db.Exec(ctx, "DELETE FROM tags WHERE id=$1", id)
	return affected(tag, err, "Tag")
}
