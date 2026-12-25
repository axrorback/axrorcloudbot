// Package repositories contains every SQL query. Nothing outside this package
// talks to PostgreSQL.
package repositories

import (
	"context"
	"errors"
	"fmt"
	"strings"
	"time"
	"unicode"

	"github.com/jackc/pgx/v5"
	"github.com/jackc/pgx/v5/pgconn"
	"github.com/jackc/pgx/v5/pgxpool"

	"github.com/axrorback/axrorcloudbot/services/go-api/internal/config"
	"github.com/axrorback/axrorcloudbot/services/go-api/pkg/apperr"
)

// querier is satisfied by a pool and by a transaction.
type querier interface {
	Exec(ctx context.Context, sql string, args ...any) (pgconn.CommandTag, error)
	Query(ctx context.Context, sql string, args ...any) (pgx.Rows, error)
	QueryRow(ctx context.Context, sql string, args ...any) pgx.Row
	SendBatch(ctx context.Context, b *pgx.Batch) pgx.BatchResults
}

// Store groups the repositories that share one connection or transaction.
type Store struct {
	pool     *pgxpool.Pool
	Articles Articles
	Taxonomy Taxonomy
	Media    Media
	Readers  Readers
	Tickets  Tickets
	Content  Content
	Settings Settings
	Activity Activity
	Outbox   Outbox
	Stats    Stats
}

func NewStore(pool *pgxpool.Pool) *Store { return newStore(pool, pool) }

func newStore(pool *pgxpool.Pool, q querier) *Store {
	return &Store{
		pool: pool, Articles: Articles{q}, Taxonomy: Taxonomy{q}, Media: Media{q}, Readers: Readers{q},
		Tickets: Tickets{q}, Content: Content{q}, Settings: Settings{q}, Activity: Activity{q},
		Outbox: Outbox{q}, Stats: Stats{q},
	}
}

// InTx runs fn in one transaction and rolls back when it returns an error.
func (s *Store) InTx(ctx context.Context, fn func(tx *Store) error) error {
	return pgx.BeginFunc(ctx, s.pool, func(tx pgx.Tx) error { return fn(newStore(s.pool, tx)) })
}

func (s *Store) Ping(ctx context.Context) error { return s.pool.Ping(ctx) }

func Connect(ctx context.Context, cfg config.Database) (*pgxpool.Pool, error) {
	pc, err := pgxpool.ParseConfig(cfg.DSN())
	if err != nil {
		return nil, errors.New("invalid database configuration") // the cause may contain the password
	}
	pc.MaxConns = int32(min(cfg.MaxConns, 1000)) //nolint:gosec // bounded
	pc.MaxConnLifetime = time.Hour
	pc.MaxConnIdleTime = 10 * time.Minute
	pc.ConnConfig.ConnectTimeout = 5 * time.Second
	pool, err := pgxpool.NewWithConfig(ctx, pc)
	if err != nil {
		return nil, fmt.Errorf("create database pool: %w", err)
	}
	if err := pool.Ping(ctx); err != nil {
		pool.Close()
		return nil, fmt.Errorf("connect to database: %w", err)
	}
	return pool, nil
}

// translate turns database errors with a meaning for the caller into app errors.
func translate(err error, what string) error {
	if err == nil {
		return nil
	}
	if errors.Is(err, pgx.ErrNoRows) {
		return apperr.NotFound(what)
	}
	var pg *pgconn.PgError
	if errors.As(err, &pg) {
		switch pg.Code {
		case "23505": // unique_violation
			return apperr.Conflict(what + " with this slug already exists.")
		case "23503", "23001": // foreign_key_violation, restrict_violation
			if strings.Contains(pg.Message, "update or delete") || strings.Contains(pg.Message, "RESTRICT") {
				return apperr.Conflict(what + " is still in use.")
			}
			return apperr.Field(foreignKeyField(pg.ConstraintName), "Does not exist.")
		}
	}
	return fmt.Errorf("%s query: %w", strings.ToLower(what), err)
}

func foreignKeyField(constraint string) string {
	switch {
	case strings.Contains(constraint, "category"):
		return "category_id"
	case strings.Contains(constraint, "tag"):
		return "tag_ids"
	default:
		return "media_id"
	}
}

func affected(tag pgconn.CommandTag, err error, what string) error {
	if err != nil {
		return translate(err, what)
	}
	if tag.RowsAffected() == 0 {
		return apperr.NotFound(what)
	}
	return nil
}

// filter collects WHERE conditions. "?" stands for the next argument.
type filter struct {
	conditions []string
	args       []any
}

func (f *filter) add(condition string, args ...any) {
	for _, arg := range args {
		f.args = append(f.args, arg)
		condition = strings.Replace(condition, "?", fmt.Sprintf("$%d", len(f.args)), 1)
	}
	f.conditions = append(f.conditions, condition)
}

func (f *filter) arg(value any) string {
	f.args = append(f.args, value)
	return fmt.Sprintf("$%d", len(f.args))
}

func (f *filter) where() string {
	if len(f.conditions) == 0 {
		return ""
	}
	return " WHERE " + strings.Join(f.conditions, " AND ")
}

// prefixQuery builds a tsquery that matches all words by prefix. Only letters and
// digits get through, so user input cannot contain tsquery operators.
func prefixQuery(search string) string {
	words := strings.FieldsFunc(strings.ToLower(search), func(r rune) bool {
		return !unicode.IsLetter(r) && !unicode.IsDigit(r)
	})
	if len(words) > 8 {
		words = words[:8]
	}
	for i, w := range words {
		words[i] = w + ":*"
	}
	return strings.Join(words, " & ")
}

func likePattern(search string) string {
	return "%" + strings.NewReplacer(`\`, `\\`, `%`, `\%`, `_`, `\_`).Replace(strings.TrimSpace(search)) + "%"
}
