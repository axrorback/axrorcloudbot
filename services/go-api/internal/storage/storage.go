// Package storage keeps uploaded files outside the database behind one interface.
package storage

import (
	"context"
	"errors"
	"io"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/minio/minio-go/v7"
	"github.com/minio/minio-go/v7/pkg/credentials"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/config"
)

var ErrNotFound = errors.New("file not found")

type Storage interface {
	Put(ctx context.Context, key string, r io.Reader, size int64, contentType string) error
	// Open returns a seekable reader, so range requests work.
	Open(ctx context.Context, key string) (io.ReadSeekCloser, error)
	Delete(ctx context.Context, key string) error
	Check(ctx context.Context) error
}

func New(cfg config.Media) (Storage, error) {
	if cfg.Storage == "s3" {
		return newS3(cfg.S3)
	}
	return newLocal(cfg.Root)
}

// Local stores files under one directory. os.Root confines every access to it.
type Local struct{ root *os.Root }

func newLocal(path string) (*Local, error) {
	if err := os.MkdirAll(path, 0o750); err != nil {
		return nil, err
	}
	root, err := os.OpenRoot(path)
	if err != nil {
		return nil, err
	}
	return &Local{root: root}, nil
}

func (l *Local) Put(_ context.Context, key string, r io.Reader, _ int64, _ string) (err error) {
	name := filepath.FromSlash(key)
	if err := l.root.MkdirAll(filepath.Dir(name), 0o750); err != nil {
		return err
	}
	// Write under a temporary name, so that a crash never leaves half a file.
	partial := name + ".part"
	f, err := l.root.OpenFile(partial, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o640)
	if err != nil {
		return err
	}
	defer func() {
		if err != nil {
			_ = l.root.Remove(partial)
		}
	}()
	if _, err = io.Copy(f, r); err != nil {
		_ = f.Close()
		return err
	}
	if err = f.Sync(); err != nil {
		_ = f.Close()
		return err
	}
	if err = f.Close(); err != nil {
		return err
	}
	return l.root.Rename(partial, name)
}

func (l *Local) Open(_ context.Context, key string) (io.ReadSeekCloser, error) {
	f, err := l.root.Open(filepath.FromSlash(key))
	if errors.Is(err, os.ErrNotExist) {
		return nil, ErrNotFound
	}
	return f, err
}

func (l *Local) Delete(_ context.Context, key string) error {
	err := l.root.Remove(filepath.FromSlash(key))
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	return err
}

func (l *Local) Check(ctx context.Context) error {
	const probe = ".health/probe"
	if err := l.Put(ctx, probe, strings.NewReader(time.Now().String()), 0, ""); err != nil {
		return errors.New("not writable")
	}
	return nil
}

// S3 works with any S3-compatible service, for example MinIO.
type S3 struct {
	client *minio.Client
	bucket string
}

func newS3(cfg config.S3) (*S3, error) {
	client, err := minio.New(cfg.Endpoint, &minio.Options{
		Creds: credentials.NewStaticV4(cfg.AccessKey, cfg.SecretKey, ""), Secure: cfg.TLS, Region: cfg.Region,
	})
	if err != nil {
		return nil, err
	}
	return &S3{client: client, bucket: cfg.Bucket}, nil
}

func (s *S3) Put(ctx context.Context, key string, r io.Reader, size int64, contentType string) error {
	_, err := s.client.PutObject(ctx, s.bucket, key, r, size, minio.PutObjectOptions{ContentType: contentType})
	return err
}

func (s *S3) Open(ctx context.Context, key string) (io.ReadSeekCloser, error) {
	object, err := s.client.GetObject(ctx, s.bucket, key, minio.GetObjectOptions{})
	if err != nil {
		return nil, err
	}
	if _, err := object.Stat(); err != nil {
		_ = object.Close()
		if minio.ToErrorResponse(err).StatusCode == 404 {
			return nil, ErrNotFound
		}
		return nil, err
	}
	return object, nil
}

func (s *S3) Delete(ctx context.Context, key string) error {
	return s.client.RemoveObject(ctx, s.bucket, key, minio.RemoveObjectOptions{})
}

func (s *S3) Check(ctx context.Context) error {
	ok, err := s.client.BucketExists(ctx, s.bucket)
	if err != nil {
		return errors.New("not reachable")
	}
	if !ok {
		return errors.New("bucket does not exist")
	}
	return nil
}
