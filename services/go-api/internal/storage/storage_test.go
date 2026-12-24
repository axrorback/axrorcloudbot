package storage

import (
	"context"
	"errors"
	"io"
	"strings"
	"testing"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/config"
)

func TestLocalStorage(t *testing.T) {
	ctx := context.Background()
	s, err := New(config.Media{Storage: "local", Root: t.TempDir()})
	if err != nil {
		t.Fatal(err)
	}
	if err := s.Put(ctx, "a/b/file.txt", strings.NewReader("salom"), 5, "text/plain"); err != nil {
		t.Fatal(err)
	}
	r, err := s.Open(ctx, "a/b/file.txt")
	if err != nil {
		t.Fatal(err)
	}
	data, _ := io.ReadAll(r)
	_ = r.Close()
	if string(data) != "salom" {
		t.Errorf("read %q", data)
	}
	for _, key := range []string{"../outside.txt", "/etc/passwd", "a/../../x"} {
		if err := s.Put(ctx, key, strings.NewReader("x"), 1, ""); err == nil {
			t.Errorf("wrote outside the root: %s", key)
		}
		if _, err := s.Open(ctx, key); err == nil {
			t.Errorf("read outside the root: %s", key)
		}
	}
	if err := s.Delete(ctx, "a/b/file.txt"); err != nil {
		t.Fatal(err)
	}
	if _, err := s.Open(ctx, "a/b/file.txt"); !errors.Is(err, ErrNotFound) {
		t.Errorf("err = %v", err)
	}
	if err := s.Delete(ctx, "a/b/file.txt"); err != nil {
		t.Errorf("deleting twice must be fine: %v", err)
	}
	if err := s.Check(ctx); err != nil {
		t.Error(err)
	}
}
