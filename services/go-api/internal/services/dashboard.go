package services

import (
	"context"
	"log/slog"

	"golang.org/x/sync/errgroup"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/repositories"
)

type Dashboard struct {
	store *repositories.Store
	users Users
}

func NewDashboard(store *repositories.Store, users Users) *Dashboard {
	return &Dashboard{store: store, users: users}
}

func (s *Dashboard) Overview(ctx context.Context, actor *models.Actor, days int) (models.Dashboard, error) {
	out := models.Dashboard{Days: days, RecentActivity: []models.Activity{}}
	g, ctx := errgroup.WithContext(ctx)
	g.Go(func() error {
		stats, err := s.users.Stats(ctx, days)
		if err != nil { // show the rest of the page anyway
			slog.WarnContext(ctx, "user statistics are unavailable", "error", err)
			return nil
		}
		out.Users = &stats
		return nil
	})
	g.Go(func() (err error) { out.Articles, err = s.store.Stats.Articles(ctx, days); return err })
	g.Go(func() (err error) { out.Tickets, err = s.store.Stats.Tickets(ctx); return err })
	g.Go(func() (err error) { out.ViewsPerDay, err = s.store.Stats.ViewsPerDay(ctx, days); return err })
	g.Go(func() (err error) { out.TicketsPerDay, err = s.store.Stats.TicketsPerDay(ctx, days); return err })
	g.Go(func() (err error) { out.Popular, err = s.store.Stats.Popular(ctx, days, 5); return err })
	if actor.Can(models.PermLogs) {
		g.Go(func() error {
			items, _, err := s.store.Activity.List(ctx, models.ActivityFilter{Page: models.Page{Size: 10}})
			if items != nil {
				out.RecentActivity = items
			}
			return err
		})
	}
	return out, g.Wait()
}

func (s *Dashboard) Activity(ctx context.Context, q models.ActivityFilter) (models.List[models.Activity], error) {
	items, total, err := s.store.Activity.List(ctx, q)
	return models.NewList(items, q.Page, total), err
}

func (s *Dashboard) Events(ctx context.Context, q models.SystemEventFilter) (models.List[models.SystemEvent], error) {
	items, total, err := s.store.Activity.Events(ctx, q)
	return models.NewList(items, q.Page, total), err
}
