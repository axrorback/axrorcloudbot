// Package services contains the business rules. Services decide who may do what
// with which data; they know nothing about HTTP or SQL.
package services

import (
	"context"
	"io"
	"log/slog"
	"time"

	"github.com/google/uuid"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/repositories"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/apperr"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/richtext"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/signer"
)

// Users is the part of the identity service that services depend on.
type Users interface {
	Users(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]models.User, error)
	FreshUser(ctx context.Context, id uuid.UUID) (models.User, bool, error)
	Search(ctx context.Context, query string) ([]uuid.UUID, error)
	Stats(ctx context.Context, days int) (models.UserStats, error)
}

// mediaURL returns the signed address of an uploaded file.
func mediaURL(s *signer.Signer, id string) string {
	return richtext.MediaPath + id + "?" + s.Query("media:"+id)
}

func optionalMediaURL(s *signer.Signer, id *uuid.UUID) string {
	if id == nil {
		return ""
	}
	return mediaURL(s, id.String())
}

// lookup fetches display names. Content must stay readable when the identity
// service is down, so a failure only costs the names.
func lookup(ctx context.Context, users Users, ids []uuid.UUID) map[uuid.UUID]models.User {
	found, err := users.Users(ctx, ids)
	if err != nil {
		slog.WarnContext(ctx, "user names are unavailable", "error", err)
	}
	return found
}

func ref(found map[uuid.UUID]models.User, id uuid.UUID) models.UserRef {
	return models.UserRef{ID: id, Name: found[id].DisplayName}
}

// audit writes an entry to the activity log, in the transaction it belongs to.
func audit(ctx context.Context, tx *repositories.Store, actor *models.Actor, action, resource, id string, meta map[string]any) error {
	return tx.Activity.Add(ctx, models.Activity{
		ActorID: &actor.ID, ActorName: actor.Name, Action: action, ResourceType: resource, ResourceID: id,
		IP: &actor.IP, Metadata: meta,
	})
}

// readUpload loads a file of at most limit bytes.
func readUpload(u models.Upload, limit int64) ([]byte, error) {
	tooLarge := apperr.TooLarge(u.Name + " is larger than the allowed size.")
	if u.Size > limit {
		return nil, tooLarge
	}
	f, err := u.Open()
	if err != nil {
		return nil, err
	}
	defer f.Close()
	data, err := io.ReadAll(io.LimitReader(f, limit+1))
	if err != nil {
		return nil, apperr.Invalid("The upload was interrupted.")
	}
	if int64(len(data)) > limit {
		return nil, tooLarge
	}
	return data, nil
}

func storageKey(kind string, id uuid.UUID, ext string) string {
	return kind + "/" + time.Now().UTC().Format("2006/01") + "/" + id.String() + ext
}
