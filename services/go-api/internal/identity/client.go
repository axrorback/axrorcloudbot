// Package identity is the client for Django's internal API.
package identity

import (
	"bytes"
	"context"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"log/slog"
	"net/http"
	"net/url"
	"time"

	"github.com/google/uuid"
	"github.com/redis/go-redis/v9"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
)

const (
	cacheTTL     = time.Minute
	maxBatch     = 200
	maxBodyBytes = 4 << 20
)

type Client struct {
	base  string
	token string
	http  *http.Client
	rdb   redis.Cmdable
}

func New(base, token string, rdb redis.Cmdable) *Client {
	return &Client{base: base, token: token, rdb: rdb, http: &http.Client{Timeout: 5 * time.Second}}
}

// Users returns the known users among ids. Results are cached for a minute.
func (c *Client) Users(ctx context.Context, ids []uuid.UUID) (map[uuid.UUID]models.User, error) {
	found := make(map[uuid.UUID]models.User, len(ids))
	missing := c.fromCache(ctx, ids, found)
	for len(missing) > 0 {
		batch := missing[:min(len(missing), maxBatch)]
		missing = missing[len(batch):]
		var users []models.User
		if err := c.call(ctx, http.MethodPost, "/users/batch", map[string]any{"ids": batch}, &users); err != nil {
			return found, err
		}
		pipe := c.rdb.Pipeline()
		for _, u := range users {
			found[u.ID] = u
			if data, err := json.Marshal(u); err == nil {
				pipe.Set(ctx, cacheKey(u.ID), data, cacheTTL)
			}
		}
		if _, err := pipe.Exec(ctx); err != nil && len(users) > 0 {
			slog.WarnContext(ctx, "could not cache users", "error", err)
		}
	}
	return found, nil
}

// FreshUser bypasses the cache. Use it for decisions, not for display.
func (c *Client) FreshUser(ctx context.Context, id uuid.UUID) (models.User, bool, error) {
	var users []models.User
	err := c.call(ctx, http.MethodPost, "/users/batch", map[string]any{"ids": []uuid.UUID{id}}, &users)
	if err != nil || len(users) == 0 {
		return models.User{}, false, err
	}
	return users[0], true, nil
}

func (c *Client) Search(ctx context.Context, query string) ([]uuid.UUID, error) {
	var out struct {
		IDs []uuid.UUID `json:"ids"`
	}
	err := c.call(ctx, http.MethodGet, "/users/search?q="+url.QueryEscape(query), nil, &out)
	return out.IDs, err
}

func (c *Client) Stats(ctx context.Context, days int) (models.UserStats, error) {
	var out models.UserStats
	err := c.call(ctx, http.MethodGet, fmt.Sprintf("/users/stats?days=%d", days), nil, &out)
	return out, err
}

// Ready checks Django's own readiness, including its database and Redis.
func (c *Client) Ready(ctx context.Context) error {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, c.base+"/readyz", nil)
	if err != nil {
		return err
	}
	res, err := c.http.Do(req)
	if err != nil {
		return errors.New("not reachable")
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("answered with status %d", res.StatusCode)
	}
	return nil
}

func (c *Client) fromCache(ctx context.Context, ids []uuid.UUID, found map[uuid.UUID]models.User) []uuid.UUID {
	unique := make([]uuid.UUID, 0, len(ids))
	seen := make(map[uuid.UUID]bool, len(ids))
	for _, id := range ids {
		if id != uuid.Nil && !seen[id] {
			seen[id] = true
			unique = append(unique, id)
		}
	}
	if len(unique) == 0 {
		return nil
	}
	keys := make([]string, len(unique))
	for i, id := range unique {
		keys[i] = cacheKey(id)
	}
	values, err := c.rdb.MGet(ctx, keys...).Result()
	if err != nil {
		return unique
	}
	var missing []uuid.UUID
	for i, value := range values {
		var user models.User
		if text, ok := value.(string); ok && json.Unmarshal([]byte(text), &user) == nil {
			found[user.ID] = user
		} else {
			missing = append(missing, unique[i])
		}
	}
	return missing
}

func (c *Client) call(ctx context.Context, method, path string, in, out any) error {
	var body io.Reader
	if in != nil {
		data, err := json.Marshal(in)
		if err != nil {
			return err
		}
		body = bytes.NewReader(data)
	}
	req, err := http.NewRequestWithContext(ctx, method, c.base+"/internal/v1"+path, body)
	if err != nil {
		return err
	}
	req.Header.Set("Authorization", "Bearer "+c.token)
	req.Header.Set("X-Service-Name", "platform")
	req.Header.Set("Content-Type", "application/json")
	res, err := c.http.Do(req)
	if err != nil {
		return fmt.Errorf("identity service: %w", err)
	}
	defer res.Body.Close()
	if res.StatusCode != http.StatusOK {
		return fmt.Errorf("identity service answered %d to %s", res.StatusCode, method)
	}
	if err := json.NewDecoder(io.LimitReader(res.Body, maxBodyBytes)).Decode(out); err != nil {
		return fmt.Errorf("identity service sent invalid JSON: %w", err)
	}
	return nil
}

func cacheKey(id uuid.UUID) string { return "platform:user:" + id.String() }
