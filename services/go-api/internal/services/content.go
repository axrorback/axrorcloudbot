package services

import (
	"context"

	"github.com/google/uuid"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/repositories"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/apperr"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/richtext"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/signer"
)

type Content struct {
	store    *repositories.Store
	articles *Articles
	signer   *signer.Signer
}

func NewContent(store *repositories.Store, articles *Articles, s *signer.Signer) *Content {
	return &Content{store: store, articles: articles, signer: s}
}

func (s *Content) Home(ctx context.Context, actor *models.Actor) (models.Home, error) {
	var home models.Home
	profile, err := s.Profile(ctx)
	if err != nil {
		return home, err
	}
	home.Profile = models.ProfileSummary{
		FullName: profile.FullName, Headline: profile.Headline, AvatarURL: profile.AvatarURL, Location: profile.Location,
	}
	featured, err := s.articles.List(ctx, actor, models.ArticleQuery{Page: models.Page{Size: 5}, Featured: true})
	if err != nil {
		return home, err
	}
	latest, err := s.articles.List(ctx, actor, models.ArticleQuery{Page: models.Page{Size: 6}})
	if err != nil {
		return home, err
	}
	home.Featured, home.Latest = featured.Items, latest.Items
	if home.Projects, err = s.store.Content.Projects(ctx, true, 4); err != nil {
		return home, err
	}
	s.signProjects(home.Projects)
	home.Updates, err = s.store.Content.Updates(ctx, 8)
	return home, err
}

func (s *Content) Profile(ctx context.Context) (models.Profile, error) {
	p, err := s.store.Content.Profile(ctx)
	if err != nil {
		return p, err
	}
	p.AvatarURL = optionalMediaURL(s.signer, p.AvatarMediaID)
	p.BioHTML = s.articles.sign(p.BioHTML)
	s.signProjects(p.Projects)
	return p, nil
}

func (s *Content) signProjects(projects []models.Project) {
	for i := range projects {
		projects[i].ImageURL = optionalMediaURL(s.signer, projects[i].ImageMediaID)
	}
}

func (s *Content) SaveProfile(ctx context.Context, actor *models.Actor, p models.Profile) (models.Profile, error) {
	bio, err := richtext.Process(p.BioHTML)
	if err != nil {
		return p, apperr.Field("bio_html", "The text could not be read.")
	}
	if len(bio.MediaIDs) > 0 {
		// Nothing would record that the image is in use, so it could be deleted.
		return p, apperr.Field("bio_html", "Images are not supported in the biography.")
	}
	for _, e := range p.Experiences {
		if e.EndedOn != nil && *e.EndedOn < e.StartedOn {
			return p, apperr.Field("experiences", "An end date is before its start date.")
		}
	}
	for _, e := range p.Education {
		if e.EndYear != nil && *e.EndYear < e.StartYear {
			return p, apperr.Field("education", "An end year is before its start year.")
		}
	}
	p.BioHTML = bio.HTML
	err = s.store.InTx(ctx, func(tx *repositories.Store) error {
		if err := tx.Content.SaveProfile(ctx, p); err != nil {
			return err
		}
		return audit(ctx, tx, actor, "content.profile_updated", "profile", "", nil)
	})
	if err != nil {
		return p, err
	}
	return s.Profile(ctx)
}

func (s *Content) Links(ctx context.Context) ([]models.Link, error) {
	return s.store.Content.Links(ctx)
}

func (s *Content) SaveLinks(ctx context.Context, actor *models.Actor, links []models.Link) ([]models.Link, error) {
	err := s.store.InTx(ctx, func(tx *repositories.Store) error {
		if err := tx.Content.SaveLinks(ctx, links); err != nil {
			return err
		}
		return audit(ctx, tx, actor, "content.links_updated", "links", "", map[string]any{"count": len(links)})
	})
	if err != nil {
		return nil, err
	}
	return s.Links(ctx)
}

func (s *Content) Settings(ctx context.Context) (models.Settings, error) {
	return s.store.Settings.Get(ctx)
}

func (s *Content) SaveSettings(ctx context.Context, actor *models.Actor, settings models.Settings) (models.Settings, error) {
	before, err := s.store.Settings.Get(ctx)
	if err != nil {
		return settings, err
	}
	err = s.store.InTx(ctx, func(tx *repositories.Store) error {
		if err := tx.Settings.Save(ctx, settings, actor.ID); err != nil {
			return err
		}
		return audit(ctx, tx, actor, "settings.updated", "settings", "content_protection",
			map[string]any{"before": before, "after": settings})
	})
	return settings, err
}

// UserActivity is the "requests and reading" view of one user for administrators.
func (s *Content) UserActivity(ctx context.Context, viewer *models.Actor, user uuid.UUID) (out models.UserActivity, err error) {
	page := models.Page{Size: 20}
	if out.Tickets, out.TicketCount, err = s.store.Tickets.ListForUser(ctx, user, models.TicketQuery{Page: page}); err != nil {
		return out, err
	}
	if out.Reading, out.ReadingCount, err = s.articles.history(ctx, viewer, user, page); err != nil {
		return out, err
	}
	if out.Tickets == nil {
		out.Tickets = []models.Ticket{}
	}
	if out.Reading == nil {
		out.Reading = []models.HistoryItem{}
	}
	out.BookmarkCount, out.CompletedCount, out.LastArticleAt, err = s.store.Readers.Summary(ctx, user)
	return out, err
}
