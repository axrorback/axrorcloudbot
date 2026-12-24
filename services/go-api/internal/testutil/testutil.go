// Package testutil starts the real application against a throwaway database.
// Tests are skipped unless POSTGRES_HOST and REDIS_HOST point to test servers.
package testutil

import (
	"bytes"
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"mime/multipart"
	"net/http"
	"net/http/httptest"
	"os"
	"strconv"
	"strings"
	"sync"
	"testing"
	"time"

	"github.com/golang-jwt/jwt/v5"
	"github.com/google/uuid"
	_ "github.com/jackc/pgx/v5/stdlib" // database/sql driver

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/app"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/config"
	"github.com/axrorback/axrorcloudbot/services/go-api/internal/models"
	"github.com/axrorback/axrorcloudbot/services/go-api/migrations"
)

const (
	JWTSecret     = "test-jwt-secret-key-0123456789abcdefgh"
	identityToken = "test-internal-platform-0123456789abcdef"
)

// Env is a running API with its database and a stand-in for Django.
type Env struct {
	*app.App
	T        testing.TB
	Handler  http.Handler
	Identity *Identity
}

func env(name, fallback string) string {
	if v := os.Getenv(name); v != "" {
		return v
	}
	return fallback
}

// New creates a database that is dropped when the test ends.
func New(t testing.TB) *Env {
	t.Helper()
	if os.Getenv("POSTGRES_HOST") == "" || os.Getenv("REDIS_HOST") == "" {
		if os.Getenv("CI") != "" {
			t.Fatal("POSTGRES_HOST and REDIS_HOST must be set in CI")
		}
		t.Skip("set POSTGRES_HOST and REDIS_HOST to run integration tests")
	}
	port, _ := strconv.Atoi(env("POSTGRES_PORT", "5432"))
	redisPort, _ := strconv.Atoi(env("REDIS_PORT", "6379"))
	db := config.Database{
		Host: os.Getenv("POSTGRES_HOST"), Port: port, Name: env("POSTGRES_DB", "postgres"),
		User: env("PLATFORM_DB_USER", "postgres"), Password: os.Getenv("PLATFORM_DB_PASSWORD"), MaxConns: 8,
	}
	admin, err := sql.Open("pgx", db.DSN())
	must(t, err)
	name := "test_" + strings.ReplaceAll(uuid.NewString(), "-", "")
	_, err = admin.Exec("CREATE DATABASE " + name)
	must(t, err)
	t.Cleanup(func() {
		_, _ = admin.Exec("DROP DATABASE " + name + " WITH (FORCE)")
		_ = admin.Close()
	})
	db.Name = name
	conn, err := sql.Open("pgx", db.DSN())
	must(t, err)
	must(t, migrations.Up(context.Background(), conn))
	must(t, conn.Close())

	identity := newIdentity(t)
	a, err := app.Connect(context.Background(), config.Config{
		Env: "test", Database: db, Redis: config.Redis{Host: os.Getenv("REDIS_HOST"), Port: redisPort, Password: os.Getenv("REDIS_PASSWORD")},
		JWTSecret: JWTSecret, MediaSigningKey: "test-media-signing-key-0123456789abcdef",
		IdentityURL: identity.server.URL, IdentityToken: identityToken,
		Media: config.Media{
			Storage: "local", Root: t.TempDir(), MaxImageBytes: 1 << 20, MaxFileBytes: 2 << 20, MaxAttachmentBytes: 1 << 20,
			URLLifetime: time.Hour,
		},
		BackupEnabled: true, BackupStatusPath: t.TempDir() + "/missing.json",
	})
	must(t, err)
	t.Cleanup(a.Close)
	h, err := a.Handler()
	must(t, err)
	return &Env{App: a, T: t, Handler: h, Identity: identity}
}

func must(t testing.TB, err error) {
	t.Helper()
	if err != nil {
		t.Fatal(err)
	}
}

// Identity imitates Django's internal API.
type Identity struct {
	server *httptest.Server
	mu     sync.Mutex
	users  map[uuid.UUID]models.User
	down   bool
}

func newIdentity(t testing.TB) *Identity {
	i := &Identity{users: map[uuid.UUID]models.User{}}
	i.server = httptest.NewServer(http.HandlerFunc(i.serve))
	t.Cleanup(i.server.Close)
	return i
}

func (i *Identity) SetDown(down bool) { i.mu.Lock(); defer i.mu.Unlock(); i.down = down }

func (i *Identity) serve(w http.ResponseWriter, r *http.Request) {
	i.mu.Lock()
	defer i.mu.Unlock()
	reply := func(v any) { _ = json.NewEncoder(w).Encode(v) }
	switch {
	case i.down:
		w.WriteHeader(http.StatusServiceUnavailable)
	case r.URL.Path == "/readyz":
		reply(map[string]string{"status": "ok"})
	case r.Header.Get("X-Service-Name") != "platform" || r.Header.Get("Authorization") != "Bearer "+identityToken:
		w.WriteHeader(http.StatusUnauthorized)
	case r.URL.Path == "/internal/v1/users/batch":
		var in struct{ IDs []uuid.UUID }
		_ = json.NewDecoder(r.Body).Decode(&in)
		out := []models.User{}
		for _, id := range in.IDs {
			if u, ok := i.users[id]; ok {
				out = append(out, u)
			}
		}
		reply(out)
	case r.URL.Path == "/internal/v1/users/search":
		ids := []uuid.UUID{}
		for id, u := range i.users {
			if strings.Contains(strings.ToLower(u.DisplayName), strings.ToLower(r.URL.Query().Get("q"))) {
				ids = append(ids, id)
			}
		}
		reply(map[string]any{"ids": ids})
	case r.URL.Path == "/internal/v1/users/stats":
		reply(models.UserStats{Total: int64(len(i.users)), Registrations: []models.DayCount{}})
	default:
		w.WriteHeader(http.StatusNotFound)
	}
}

// Client calls the API as one person. A zero User is anonymous.
type Client struct {
	env   *Env
	User  models.User
	Token string
	IP    string
}

func (e *Env) Anonymous() *Client { return &Client{env: e, IP: "192.0.2.1"} }

// As registers a person with permissions and signs them in.
func (e *Env) As(name string, perms ...string) *Client {
	u := models.User{ID: uuid.Must(uuid.NewV7()), DisplayName: name, Status: "active", Role: "user", Permissions: perms}
	e.Identity.mu.Lock()
	e.Identity.users[u.ID] = u
	e.Identity.mu.Unlock()
	return &Client{env: e, User: u, Token: Token(u, nil), IP: "192.0.2.1"}
}

// Token signs an access token. change may alter the claims before signing.
func Token(u models.User, change func(jwt.MapClaims)) string {
	now := time.Now()
	client := "miniapp"
	if len(u.Permissions) > 0 {
		client = "admin"
	}
	claims := jwt.MapClaims{
		"iss": "identity", "aud": "platform", "sub": u.ID.String(), "sid": uuid.NewString(), "client": client,
		"role": u.Role, "perms": u.Permissions, "name": u.DisplayName, "username": "",
		"iat": now.Unix(), "iat_ms": now.UnixMilli(), "exp": now.Add(10 * time.Minute).Unix(),
	}
	if change != nil {
		change(claims)
	}
	token, _ := jwt.NewWithClaims(jwt.SigningMethodHS256, claims).SignedString([]byte(JWTSecret))
	return token
}

type Response struct {
	Status int
	Header http.Header
	Body   []byte
	t      testing.TB
}

// Want fails the test unless the status matches.
func (r Response) Want(status int) Response {
	r.t.Helper()
	if r.Status != status {
		r.t.Fatalf("status = %d, want %d: %s", r.Status, status, r.Body)
	}
	return r
}

// Into decodes the body.
func (r Response) Into(v any) Response {
	r.t.Helper()
	if err := json.Unmarshal(r.Body, v); err != nil {
		r.t.Fatalf("decode %s: %v", r.Body, err)
	}
	return r
}

func (r Response) Code() string {
	var e struct{ Error struct{ Code string } }
	_ = json.Unmarshal(r.Body, &e)
	return e.Error.Code
}

func (c *Client) Do(method, path string, body any) Response {
	c.env.T.Helper()
	var reader io.Reader
	if body != nil {
		data, err := json.Marshal(body)
		must(c.env.T, err)
		reader = bytes.NewReader(data)
	}
	return c.send(method, path, "application/json", reader)
}

func (c *Client) Get(path string) Response             { return c.Do(http.MethodGet, path, nil) }
func (c *Client) Post(path string, body any) Response  { return c.Do(http.MethodPost, path, body) }
func (c *Client) Put(path string, body any) Response   { return c.Do(http.MethodPut, path, body) }
func (c *Client) Patch(path string, body any) Response { return c.Do(http.MethodPatch, path, body) }
func (c *Client) Delete(path string) Response          { return c.Do(http.MethodDelete, path, nil) }

type File struct {
	Name string
	Data []byte
}

// Form posts a multipart form.
func (c *Client) Form(path string, fields map[string]string, files ...File) Response {
	c.env.T.Helper()
	var buf bytes.Buffer
	w := multipart.NewWriter(&buf)
	for k, v := range fields {
		must(c.env.T, w.WriteField(k, v))
	}
	for _, f := range files {
		part, err := w.CreateFormFile("files", f.Name)
		must(c.env.T, err)
		_, err = part.Write(f.Data)
		must(c.env.T, err)
	}
	must(c.env.T, w.Close())
	return c.send(http.MethodPost, path, w.FormDataContentType(), &buf)
}

func (c *Client) send(method, path, contentType string, body io.Reader) Response {
	req := httptest.NewRequest(method, path, body)
	req.Header.Set("Content-Type", contentType)
	req.Header.Set("X-Real-IP", c.IP)
	if c.Token != "" {
		req.Header.Set("Authorization", "Bearer "+c.Token)
	}
	rec := httptest.NewRecorder()
	c.env.Handler.ServeHTTP(rec, req)
	return Response{Status: rec.Code, Header: rec.Header(), Body: rec.Body.Bytes(), t: c.env.T}
}

func Path(format string, args ...any) string { return "/api/v1" + fmt.Sprintf(format, args...) }
