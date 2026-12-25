package services

import (
	"context"
	"crypto/hmac"
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"strings"
	"time"

	"github.com/google/uuid"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/repositories"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/apperr"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/richtext"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/signer"
)

const relatedArticles = 4

type Articles struct {
	store  *repositories.Store
	users  Users
	signer *signer.Signer
	secret []byte
	now    func() time.Time
}

func NewArticles(store *repositories.Store, users Users, s *signer.Signer, secret string) *Articles {
	return &Articles{store: store, users: users, signer: s, secret: []byte(secret), now: time.Now}
}

func readerID(actor *models.Actor) *uuid.UUID {
	if actor == nil {
		return nil
	}
	return &actor.ID
}

// readable is the access rule for the body of a published article.
func readable(visibility string, actor *models.Actor) bool {
	switch visibility {
	case models.VisibilityPublic:
		return true
	case models.VisibilityMembers:
		return actor != nil
	default:
		return false
	}
}

func (s *Articles) List(ctx context.Context, actor *models.Actor, q models.ArticleQuery) (models.List[models.ArticleCard], error) {
	items, total, err := s.store.Articles.ListPublic(ctx, readerID(actor), q)
	if err != nil {
		return models.List[models.ArticleCard]{}, err
	}
	return models.NewList(s.cards(ctx, actor, items), q.Page, total), nil
}

func (s *Articles) Read(ctx context.Context, actor *models.Actor, slug string) (models.ArticleDetail, error) {
	article, err := s.store.Articles.PublishedBySlug(ctx, readerID(actor), slug)
	if err != nil {
		return models.ArticleDetail{}, err
	}
	if article.Visibility == models.VisibilityPrivate {
		return models.ArticleDetail{}, apperr.NotFound("Article") // do not reveal that it exists
	}
	return s.detail(ctx, actor, article, readable(article.Visibility, actor))
}

// Preview renders any article the way readers will see it.
func (s *Articles) Preview(ctx context.Context, actor *models.Actor, id uuid.UUID) (models.ArticleDetail, error) {
	article, err := s.store.Articles.ByID(ctx, id)
	if err != nil {
		return models.ArticleDetail{}, err
	}
	return s.detail(ctx, actor, article, true)
}

func (s *Articles) detail(ctx context.Context, actor *models.Actor, article models.Article, allowed bool) (models.ArticleDetail, error) {
	related, err := s.store.Articles.Related(ctx, readerID(actor), article.ID, relatedArticles)
	if err != nil {
		return models.ArticleDetail{}, err
	}
	cards := s.cards(ctx, actor, append([]models.Article{article}, related...))
	out := models.ArticleDetail{
		ArticleCard: cards[0], Related: cards[1:], TOC: []richtext.Heading{},
		SEO: models.SEO{Title: article.SEOTitle, Description: article.SEODescription, Keywords: article.SEOKeywords},
	}
	out.Locked = !allowed
	if article.PublishedAt != nil {
		if out.Previous, out.Next, err = s.store.Articles.Neighbours(ctx, article); err != nil {
			return out, err
		}
	}
	if !allowed {
		return out, nil
	}
	content, toc, err := s.store.Articles.Body(ctx, article.ID)
	if err != nil {
		return out, err
	}
	out.ContentHTML = s.sign(content)
	out.TOC = toc
	if article.Protected {
		settings, err := s.store.Settings.Get(ctx)
		if err != nil {
			return out, err
		}
		out.Protection = s.protection(settings, actor)
	}
	return out, nil
}

func (s *Articles) protection(settings models.Settings, actor *models.Actor) *models.Protection {
	p := &models.Protection{
		BlockSelection: settings.BlockSelection, BlockContextMenu: settings.BlockContextMenu, BlockShortcuts: settings.BlockShortcuts,
	}
	if settings.WatermarkEnabled {
		name, id := "guest", "anonymous"
		if actor != nil {
			name, id = actor.Name, actor.ID.String()[24:] // last block: enough to find the account
			if actor.Username != "" {
				name = "@" + actor.Username
			}
		}
		p.Watermark = &models.Watermark{
			Text: strings.NewReplacer("{name}", name, "{id}", id, "{date}", s.now().UTC().Format("2006-01-02")).
				Replace(settings.WatermarkTemplate),
			Opacity: settings.WatermarkOpacity,
		}
	}
	return p
}

func (s *Articles) sign(content string) string {
	return richtext.SignMedia(content, func(id string) string { return mediaURL(s.signer, id) })
}

// RecordView counts a view. Anonymous visitors are told apart by a keyed hash
// that changes daily, so no address is stored.
func (s *Articles) RecordView(ctx context.Context, actor *models.Actor, slug, ip, agent string) error {
	article, err := s.readableBySlug(ctx, actor, slug)
	if err != nil {
		return err
	}
	visitor := ""
	if actor != nil {
		visitor = "u:" + actor.ID.String()
	} else {
		mac := hmac.New(sha256.New, s.secret)
		fmt.Fprintf(mac, "%s\n%s\n%s", s.now().UTC().Format(time.DateOnly), ip, agent)
		visitor = "a:" + hex.EncodeToString(mac.Sum(nil)[:16])
	}
	return s.store.Readers.AddView(ctx, article.ID, visitor, readerID(actor))
}

func (s *Articles) readableBySlug(ctx context.Context, actor *models.Actor, slug string) (models.Article, error) {
	article, err := s.store.Articles.PublishedBySlug(ctx, readerID(actor), slug)
	if err == nil && !readable(article.Visibility, actor) {
		err = apperr.NotFound("Article")
	}
	return article, err
}

func (s *Articles) readableByID(ctx context.Context, actor *models.Actor, id uuid.UUID) error {
	article, err := s.store.Articles.PublishedByID(ctx, readerID(actor), id)
	if err == nil && !readable(article.Visibility, actor) {
		err = apperr.NotFound("Article")
	}
	return err
}

func (s *Articles) Bookmarks(ctx context.Context, actor *models.Actor, page models.Page) (models.List[models.ArticleCard], error) {
	items, total, err := s.store.Readers.Bookmarks(ctx, actor.ID, page)
	return models.NewList(s.cards(ctx, actor, items), page, total), err
}

func (s *Articles) SetBookmark(ctx context.Context, actor *models.Actor, id uuid.UUID, on bool) error {
	if !on {
		return s.store.Readers.RemoveBookmark(ctx, actor.ID, id)
	}
	if err := s.readableByID(ctx, actor, id); err != nil {
		return err
	}
	return s.store.Readers.AddBookmark(ctx, actor.ID, id)
}

func (s *Articles) History(ctx context.Context, actor *models.Actor, page models.Page) (models.List[models.HistoryItem], error) {
	items, total, err := s.history(ctx, actor, actor.ID, page)
	return models.NewList(items, page, total), err
}

func (s *Articles) history(ctx context.Context, viewer *models.Actor, user uuid.UUID, page models.Page) ([]models.HistoryItem, int64, error) {
	read, total, err := s.store.Readers.History(ctx, user, page)
	if err != nil {
		return nil, 0, err
	}
	articles := make([]models.Article, len(read))
	for i, r := range read {
		articles[i] = r.Article
	}
	items := make([]models.HistoryItem, len(read))
	for i, card := range s.cards(ctx, viewer, articles) {
		items[i] = models.HistoryItem{Article: card, Progress: card.Progress, LastReadAt: read[i].LastReadAt}
	}
	return items, total, nil
}

func (s *Articles) SaveProgress(ctx context.Context, actor *models.Actor, id uuid.UUID, progress int) error {
	if err := s.readableByID(ctx, actor, id); err != nil {
		return err
	}
	return s.store.Readers.SaveProgress(ctx, actor.ID, id, progress)
}

func (s *Articles) ClearHistory(ctx context.Context, actor *models.Actor) error {
	return s.store.Readers.ClearHistory(ctx, actor.ID)
}

// --- Administration ---------------------------------------------------------

func (s *Articles) AdminList(ctx context.Context, q models.AdminArticleQuery) (models.List[models.AdminArticle], error) {
	items, total, err := s.store.Articles.ListAdmin(ctx, q)
	if err != nil {
		return models.List[models.AdminArticle]{}, err
	}
	out := make([]models.AdminArticle, len(items))
	for i, card := range s.cards(ctx, nil, items) {
		out[i] = adminArticle(items[i], card)
	}
	return models.NewList(out, q.Page, total), nil
}

func (s *Articles) AdminGet(ctx context.Context, id uuid.UUID) (models.AdminArticle, error) {
	article, err := s.store.Articles.ByID(ctx, id)
	if err != nil {
		return models.AdminArticle{}, err
	}
	out := adminArticle(article, s.cards(ctx, nil, []models.Article{article})[0])
	content, _, err := s.store.Articles.Body(ctx, id)
	// Signed so that the editor can show images; signatures are removed on save.
	out.ContentHTML = s.sign(content)
	return out, err
}

func (s *Articles) Create(ctx context.Context, actor *models.Actor, in models.ArticleInput) (models.AdminArticle, error) {
	var id uuid.UUID
	err := s.save(ctx, actor, uuid.Nil, in, func(tx *repositories.Store, v repositories.ArticleValues) (err error) {
		if id, err = tx.Articles.Create(ctx, v); err != nil {
			return err
		}
		return audit(ctx, tx, actor, "article.created", "article", id.String(), map[string]any{"title": in.Title})
	})
	if err != nil {
		return models.AdminArticle{}, err
	}
	return s.AdminGet(ctx, id)
}

func (s *Articles) Update(ctx context.Context, actor *models.Actor, id uuid.UUID, in models.ArticleInput) (models.AdminArticle, error) {
	current, err := s.store.Articles.ByID(ctx, id)
	if err != nil {
		return models.AdminArticle{}, err
	}
	// Changing something readers already see is a form of publishing.
	if current.Status != models.StatusDraft && !actor.Can(models.PermArticlesPub) {
		return models.AdminArticle{}, apperr.Forbidden("You cannot change published articles.")
	}
	if in.Slug == "" {
		in.Slug = current.Slug
	}
	err = s.save(ctx, actor, id, in, func(tx *repositories.Store, v repositories.ArticleValues) error {
		if err := tx.Articles.Update(ctx, id, v); err != nil {
			return err
		}
		return audit(ctx, tx, actor, "article.updated", "article", id.String(), map[string]any{"title": in.Title})
	})
	if err != nil {
		return models.AdminArticle{}, err
	}
	return s.AdminGet(ctx, id)
}

func (s *Articles) save(ctx context.Context, actor *models.Actor, id uuid.UUID, in models.ArticleInput,
	write func(*repositories.Store, repositories.ArticleValues) error,
) error {
	doc, err := richtext.Process(in.ContentHTML)
	if err != nil {
		return apperr.Field("content_html", "The content could not be read.")
	}
	minutes := doc.ReadingMinutes
	if in.ReadingMinutes != nil {
		minutes = *in.ReadingMinutes
	}
	if in.CoverMediaID != nil {
		cover, err := s.store.Media.ByID(ctx, *in.CoverMediaID)
		if err != nil || cover.Kind != "image" {
			return apperr.Field("cover_media_id", "Choose an uploaded image.")
		}
	}
	return s.store.InTx(ctx, func(tx *repositories.Store) error {
		slug := in.Slug
		if slug == "" {
			if slug, err = freeSlug(ctx, tx, in.Title, id); err != nil {
				return err
			}
		}
		return write(tx, repositories.ArticleValues{Input: in, Slug: slug, Document: doc, ReadingTime: minutes, AuthorID: actor.ID})
	})
}

// freeSlug derives a slug from the title and numbers it when it is taken.
func freeSlug(ctx context.Context, tx *repositories.Store, title string, except uuid.UUID) (string, error) {
	base := richtext.Slug(title)
	if base == "" {
		base = "article"
	}
	for n := 1; n < 50; n++ {
		slug := base
		if n > 1 {
			slug = fmt.Sprintf("%s-%d", strings.TrimRight(base[:min(len(base), 76)], "-"), n)
		}
		taken, err := tx.Articles.SlugTaken(ctx, slug, except)
		if err != nil || !taken {
			return slug, err
		}
	}
	return "", apperr.Field("slug", "Choose a slug, all generated ones are taken.")
}

func (s *Articles) Publish(ctx context.Context, actor *models.Actor, id uuid.UUID) error {
	article, err := s.store.Articles.ByID(ctx, id)
	if err != nil {
		return err
	}
	if err := s.assertComplete(ctx, article); err != nil {
		return err
	}
	return s.transition(ctx, actor, article, "article.published", nil, func(tx *repositories.Store) error {
		return tx.Articles.Publish(ctx, id)
	})
}

func (s *Articles) Unpublish(ctx context.Context, actor *models.Actor, id uuid.UUID) error {
	article, err := s.store.Articles.ByID(ctx, id)
	if err != nil {
		return err
	}
	return s.transition(ctx, actor, article, "article.unpublished", nil, func(tx *repositories.Store) error {
		return tx.Articles.Unpublish(ctx, id)
	})
}

func (s *Articles) Schedule(ctx context.Context, actor *models.Actor, id uuid.UUID, at time.Time) error {
	if !at.After(s.now()) {
		return apperr.Field("publish_at", "Choose a time in the future.")
	}
	article, err := s.store.Articles.ByID(ctx, id)
	if err != nil {
		return err
	}
	if article.Status == models.StatusPublished {
		return apperr.Conflict("The article is already published. Unpublish it first.")
	}
	if err := s.assertComplete(ctx, article); err != nil {
		return err
	}
	return s.transition(ctx, actor, article, "article.scheduled", map[string]any{"publish_at": at.UTC()}, func(tx *repositories.Store) error {
		return tx.Articles.Schedule(ctx, id, at)
	})
}

func (s *Articles) Delete(ctx context.Context, actor *models.Actor, id uuid.UUID) error {
	article, err := s.store.Articles.ByID(ctx, id)
	if err != nil {
		return err
	}
	return s.transition(ctx, actor, article, "article.deleted", nil, func(tx *repositories.Store) error {
		return tx.Articles.Delete(ctx, id)
	})
}

func (s *Articles) assertComplete(ctx context.Context, article models.Article) error {
	missing := map[string]string{}
	content, _, err := s.store.Articles.Body(ctx, article.ID)
	if err != nil {
		return err
	}
	if strings.TrimSpace(content) == "" {
		missing["content_html"] = "Write the article before publishing."
	}
	if strings.TrimSpace(article.Excerpt) == "" {
		missing["excerpt"] = "Add a short description before publishing."
	}
	if len(missing) > 0 {
		return apperr.Validation(missing)
	}
	return nil
}

func (s *Articles) transition(ctx context.Context, actor *models.Actor, article models.Article, action string,
	extra map[string]any, change func(*repositories.Store) error,
) error {
	meta := map[string]any{"title": article.Title}
	for k, v := range extra {
		meta[k] = v
	}
	return s.store.InTx(ctx, func(tx *repositories.Store) error {
		if err := change(tx); err != nil {
			return err
		}
		return audit(ctx, tx, actor, action, "article", article.ID.String(), meta)
	})
}

// cards converts articles to what readers may see in lists.
func (s *Articles) cards(ctx context.Context, actor *models.Actor, articles []models.Article) []models.ArticleCard {
	out := make([]models.ArticleCard, len(articles))
	if len(articles) == 0 {
		return out
	}
	ids := make([]uuid.UUID, len(articles))
	for i, a := range articles {
		ids[i] = a.AuthorID
	}
	names := lookup(ctx, s.users, ids)
	for i, a := range articles {
		out[i] = models.ArticleCard{
			ID: a.ID, Title: a.Title, Slug: a.Slug, Excerpt: a.Excerpt, CoverURL: optionalMediaURL(s.signer, a.CoverMediaID),
			Category: a.Category, Tags: a.Tags, Author: ref(names, a.AuthorID), Visibility: a.Visibility,
			Locked: !readable(a.Visibility, actor), Featured: a.Featured, Price: a.Price, ReadingMinutes: a.ReadingMinutes,
			ViewCount: a.ViewCount, PublishedAt: a.PublishedAt, UpdatedAt: a.UpdatedAt, Bookmarked: a.Bookmarked, Progress: a.Progress,
		}
	}
	return out
}

func adminArticle(a models.Article, card models.ArticleCard) models.AdminArticle {
	card.Locked = false
	return models.AdminArticle{
		ArticleCard: card, CoverMediaID: a.CoverMediaID, Status: a.Status, Protected: a.Protected, ScheduledAt: a.ScheduledAt,
		CreatedAt: a.CreatedAt, Version: a.Version, ReadingOverride: a.ReadingOverride,
		SEO: models.SEO{Title: a.SEOTitle, Description: a.SEODescription, Keywords: a.SEOKeywords},
	}
}

// --- Categories and tags ----------------------------------------------------

func (s *Articles) Categories(ctx context.Context, admin bool) ([]models.Category, error) {
	return s.store.Taxonomy.Categories(ctx, admin)
}

func (s *Articles) Tags(ctx context.Context, admin bool) ([]models.Tag, error) {
	return s.store.Taxonomy.Tags(ctx, admin)
}

// SaveCategory creates a category when id is Nil. It returns the id.
func (s *Articles) SaveCategory(ctx context.Context, actor *models.Actor, id uuid.UUID, in models.CategoryInput) (uuid.UUID, error) {
	return s.saveTerm(ctx, actor, id, "category", in.Name, in.Slug, s.store.Taxonomy.CategoryExists,
		func(tx *repositories.Store, id uuid.UUID, slug string) error {
			return tx.Taxonomy.SaveCategory(ctx, id, in, slug)
		})
}

func (s *Articles) SaveTag(ctx context.Context, actor *models.Actor, id uuid.UUID, in models.TagInput) (uuid.UUID, error) {
	return s.saveTerm(ctx, actor, id, "tag", in.Name, in.Slug, s.store.Taxonomy.TagExists,
		func(tx *repositories.Store, id uuid.UUID, slug string) error {
			return tx.Taxonomy.SaveTag(ctx, id, in.Name, slug)
		})
}

func (s *Articles) saveTerm(ctx context.Context, actor *models.Actor, id uuid.UUID, kind, name, slug string,
	exists func(context.Context, uuid.UUID) (bool, error), write func(*repositories.Store, uuid.UUID, string) error,
) (uuid.UUID, error) {
	action := kind + ".updated"
	if id == uuid.Nil {
		id, action = uuid.Must(uuid.NewV7()), kind+".created"
	} else if ok, err := exists(ctx, id); err != nil {
		return id, err
	} else if !ok {
		return id, apperr.NotFound(strings.ToUpper(kind[:1]) + kind[1:])
	}
	if slug == "" {
		if slug = richtext.Slug(name); slug == "" {
			return id, apperr.Field("slug", "Enter a slug.")
		}
	}
	return id, s.store.InTx(ctx, func(tx *repositories.Store) error {
		if err := write(tx, id, slug); err != nil {
			return err
		}
		return audit(ctx, tx, actor, action, kind, id.String(), map[string]any{"name": name})
	})
}

func (s *Articles) DeleteCategory(ctx context.Context, actor *models.Actor, id uuid.UUID) error {
	return s.store.InTx(ctx, func(tx *repositories.Store) error {
		if err := tx.Taxonomy.DeleteCategory(ctx, id); err != nil {
			return err
		}
		return audit(ctx, tx, actor, "category.deleted", "category", id.String(), nil)
	})
}

func (s *Articles) DeleteTag(ctx context.Context, actor *models.Actor, id uuid.UUID) error {
	return s.store.InTx(ctx, func(tx *repositories.Store) error {
		if err := tx.Taxonomy.DeleteTag(ctx, id); err != nil {
			return err
		}
		return audit(ctx, tx, actor, "tag.deleted", "tag", id.String(), nil)
	})
}
