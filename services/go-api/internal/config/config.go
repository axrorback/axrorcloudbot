// Package config reads and validates the environment. Load reports every problem
// at once, so a deployment is fixed in one round.
package config

import (
	"errors"
	"fmt"
	"net/url"
	"os"
	"strconv"
	"strings"
	"time"
)

type Config struct {
	Env      string
	LogLevel string
	Port     int

	Database Database
	Redis    Redis

	JWTSecret       string
	MediaSigningKey string
	IdentityURL     string
	IdentityToken   string
	BotHealthURL    string
	CORSOrigins     []string

	Media            Media
	BackupEnabled    bool
	BackupStatusPath string
}

type Database struct {
	Host, Name, User, Password string
	Port, MaxConns             int
}

func (d Database) DSN() string {
	u := url.URL{
		Scheme: "postgres", User: url.UserPassword(d.User, d.Password),
		Host: fmt.Sprintf("%s:%d", d.Host, d.Port), Path: d.Name,
	}
	return u.String()
}

type Redis struct {
	Host, Password string
	Port           int
}

func (r Redis) Addr() string { return fmt.Sprintf("%s:%d", r.Host, r.Port) }

type Media struct {
	Storage            string
	Root               string
	MaxImageBytes      int64
	MaxFileBytes       int64
	MaxAttachmentBytes int64
	URLLifetime        time.Duration
	S3                 S3
}

type S3 struct {
	Endpoint, Region, Bucket, AccessKey, SecretKey string
	TLS                                            bool
}

func (c Config) Production() bool { return c.Env == "production" }

func Load() (Config, error) {
	r := reader{}
	cfg := Config{
		Env:      r.oneOf("APP_ENV", "production", "development", "test", "production"),
		LogLevel: r.oneOf("LOG_LEVEL", "info", "debug", "info", "warning", "error"),
		Port:     r.integer("GO_API_PORT", 8090),
		Database: Database{
			Host: r.required("POSTGRES_HOST"), Port: r.integer("POSTGRES_PORT", 5432),
			Name: r.required("POSTGRES_DB"), User: r.required("PLATFORM_DB_USER"),
			Password: r.required("PLATFORM_DB_PASSWORD"), MaxConns: r.integer("DB_MAX_CONNS", 10),
		},
		Redis: Redis{
			Host: r.required("REDIS_HOST"), Port: r.integer("REDIS_PORT", 6379), Password: os.Getenv("REDIS_PASSWORD"),
		},
		JWTSecret:       r.secret("JWT_SECRET_KEY"),
		MediaSigningKey: r.secret("MEDIA_SIGNING_KEY"),
		IdentityURL:     strings.TrimRight(r.required("IDENTITY_URL"), "/"),
		IdentityToken:   r.secret("INTERNAL_TOKEN_PLATFORM"),
		BotHealthURL:    os.Getenv("BOT_HEALTH_URL"),
		CORSOrigins:     list("CORS_ALLOWED_ORIGINS"),
		Media: Media{
			Storage:            r.oneOf("MEDIA_STORAGE", "local", "local", "s3"),
			Root:               os.Getenv("MEDIA_ROOT"),
			MaxImageBytes:      int64(r.integer("MEDIA_MAX_IMAGE_MB", 10)) << 20,
			MaxFileBytes:       int64(r.integer("MEDIA_MAX_FILE_MB", 50)) << 20,
			MaxAttachmentBytes: int64(r.integer("ATTACHMENT_MAX_MB", 15)) << 20,
			URLLifetime:        2 * time.Hour,
		},
		BackupEnabled:    r.boolean("BACKUP_ENABLED", true),
		BackupStatusPath: os.Getenv("BACKUP_STATUS_PATH"),
	}
	switch cfg.Media.Storage {
	case "local":
		r.required("MEDIA_ROOT")
	case "s3":
		cfg.Media.S3 = S3{
			Endpoint: r.required("S3_ENDPOINT"), Region: os.Getenv("S3_REGION"), Bucket: r.required("S3_BUCKET"),
			AccessKey: r.required("S3_ACCESS_KEY"), SecretKey: r.required("S3_SECRET_KEY"), TLS: r.boolean("S3_USE_TLS", true),
		}
	}
	if cfg.Production() && cfg.Redis.Password == "" {
		r.fail("REDIS_PASSWORD is required in production")
	}
	if cfg.JWTSecret != "" && cfg.JWTSecret == cfg.MediaSigningKey {
		r.fail("MEDIA_SIGNING_KEY must differ from JWT_SECRET_KEY")
	}
	return cfg, errors.Join(r.problems...)
}

type reader struct{ problems []error }

func (r *reader) fail(format string, args ...any) {
	r.problems = append(r.problems, fmt.Errorf(format, args...))
}

func (r *reader) required(name string) string {
	value := strings.TrimSpace(os.Getenv(name))
	if value == "" {
		r.fail("%s is required", name)
	}
	return value
}

func (r *reader) secret(name string) string {
	value := r.required(name)
	if value != "" && len(value) < 32 {
		r.fail("%s must be at least 32 characters", name)
	}
	return value
}

func (r *reader) integer(name string, fallback int) int {
	raw := os.Getenv(name)
	if raw == "" {
		return fallback
	}
	value, err := strconv.Atoi(raw)
	if err != nil || value <= 0 {
		r.fail("%s must be a positive integer", name)
	}
	return value
}

func (r *reader) boolean(name string, fallback bool) bool {
	raw := os.Getenv(name)
	if raw == "" {
		return fallback
	}
	value, err := strconv.ParseBool(raw)
	if err != nil {
		r.fail("%s must be true or false", name)
	}
	return value
}

func (r *reader) oneOf(name, fallback string, allowed ...string) string {
	value := os.Getenv(name)
	if value == "" {
		return fallback
	}
	for _, a := range allowed {
		if value == a {
			return value
		}
	}
	r.fail("%s must be one of %s", name, strings.Join(allowed, ", "))
	return fallback
}

func list(name string) []string {
	var out []string
	for _, item := range strings.Split(os.Getenv(name), ",") {
		if item = strings.TrimSpace(item); item != "" {
			out = append(out, item)
		}
	}
	return out
}
