package services

import (
	"bytes"
	"context"
	"io"
	"log/slog"

	"github.com/google/uuid"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/config"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/repositories"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/storage"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/apperr"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/richtext"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/signer"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/sniff"
)

type Media struct {
	store  *repositories.Store
	files  storage.Storage
	signer *signer.Signer
	limits config.Media
}

func NewMedia(store *repositories.Store, files storage.Storage, s *signer.Signer, limits config.Media) *Media {
	return &Media{store: store, files: files, signer: s, limits: limits}
}

func (s *Media) Upload(ctx context.Context, actor *models.Actor, u models.Upload) (models.Media, error) {
	data, err := readUpload(u, max(s.limits.MaxImageBytes, s.limits.MaxFileBytes))
	if err != nil {
		return models.Media{}, err
	}
	info, ok := sniff.Detect(u.Name, data)
	if !ok || info.Kind == "document" {
		return models.Media{}, apperr.UnsupportedMedia("Use a JPEG, PNG, WebP, GIF, MP4, WebM or MP3 file.")
	}
	if info.Kind == "image" && int64(len(data)) > s.limits.MaxImageBytes {
		return models.Media{}, apperr.TooLarge("The image is larger than the allowed size.")
	}
	if info.MIME == "image/jpeg" {
		data = sniff.StripJPEGMetadata(data)
	}
	id := uuid.Must(uuid.NewV7())
	m := models.Media{
		ID: id, Kind: info.Kind, StorageKey: storageKey("media", id, info.Ext), OriginalName: cleanName(u.Name),
		MIMEType: info.MIME, SizeBytes: int64(len(data)), UploadedBy: actor.ID,
	}
	if info.Width > 0 {
		m.Width, m.Height = &info.Width, &info.Height
	}
	if err := s.files.Put(ctx, m.StorageKey, bytes.NewReader(data), m.SizeBytes, m.MIMEType); err != nil {
		return models.Media{}, apperr.Unavailable(err)
	}
	err = s.store.InTx(ctx, func(tx *repositories.Store) error {
		if err := tx.Media.Create(ctx, m); err != nil {
			return err
		}
		return audit(ctx, tx, actor, "media.uploaded", "media", id.String(), map[string]any{"name": m.OriginalName})
	})
	if err != nil {
		s.discard(ctx, m.StorageKey)
		return models.Media{}, err
	}
	stored, err := s.store.Media.ByID(ctx, id)
	return s.withURL(stored), err
}

func (s *Media) List(ctx context.Context, q models.MediaQuery) (models.List[models.Media], error) {
	items, total, err := s.store.Media.List(ctx, q)
	for i := range items {
		items[i] = s.withURL(items[i])
	}
	return models.NewList(items, q.Page, total), err
}

// Open serves a file to whoever holds a valid signature. Signatures are only
// handed out together with content the caller was allowed to read.
func (s *Media) Open(ctx context.Context, id uuid.UUID, exp, sig string) (models.Media, io.ReadSeekCloser, error) {
	if !s.signer.Valid("media:"+id.String(), exp, sig) {
		return models.Media{}, nil, apperr.Forbidden("This link has expired.")
	}
	m, err := s.store.Media.ByID(ctx, id)
	if err != nil {
		return m, nil, err
	}
	f, err := s.files.Open(ctx, m.StorageKey)
	return m, f, storageError(err)
}

func (s *Media) Delete(ctx context.Context, actor *models.Actor, id uuid.UUID) error {
	var key string
	err := s.store.InTx(ctx, func(tx *repositories.Store) (err error) {
		if key, err = tx.Media.Delete(ctx, id); err != nil {
			return err
		}
		return audit(ctx, tx, actor, "media.deleted", "media", id.String(), nil)
	})
	if err == nil {
		s.discard(ctx, key)
	}
	return err
}

func (s *Media) withURL(m models.Media) models.Media {
	m.Path = richtext.MediaPath + m.ID.String()
	m.URL = mediaURL(s.signer, m.ID.String())
	return m
}

func (s *Media) discard(ctx context.Context, key string) { discard(ctx, s.files, key) }

func discard(ctx context.Context, files storage.Storage, key string) {
	if err := files.Delete(context.WithoutCancel(ctx), key); err != nil {
		slog.ErrorContext(ctx, "could not delete a stored file", "key", key, "error", err)
	}
}
