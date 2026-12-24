# Database

One PostgreSQL database, two schemas, no shared tables.

| Schema | Owner role | Migrations | Contents |
| --- | --- | --- | --- |
| `identity` | `IDENTITY_DB_USER` | Django (`manage.py migrate`) | accounts, profiles, sessions, event outbox |
| `platform` | `PLATFORM_DB_USER` | goose, embedded in `cmd/migrate` | articles, support, content, logs |

`POSTGRES_USER` is used only for bootstrap, backup and restore. Neither service role
can read the other schema. `deploy/postgres/init/10-roles.sh` creates the roles and
schemas on the first start of an empty volume.

## Cross-service references

Columns such as `platform.articles.author_id` or `platform.tickets.user_id` hold
`identity.accounts_user.id` (UUID). There is intentionally no foreign key across
schemas. Go obtains names and roles from Django's internal API in batches
(`POST /internal/v1/users/batch`, cached in Redis for a minute), which also avoids
N+1 calls on list pages.

## Entities

```mermaid
erDiagram
  accounts_user ||--o{ accounts_session : has
  accounts_user ||--|| profiles_profile : has
  accounts_user ||..o{ tickets : "logical reference"
  accounts_user ||..o{ articles : "logical reference"
  categories ||--o{ articles : groups
  articles ||--o{ article_tags : has
  tags ||--o{ article_tags : has
  articles ||--o{ article_media : uses
  media ||--o{ article_media : used_by
  articles ||--o{ article_views : records
  articles ||--o{ bookmarks : saved_as
  articles ||--o{ reading_history : read_as
  tickets ||--o{ ticket_messages : contains
  ticket_messages ||--o{ attachments : carries
```

### identity

* `accounts_user`: UUID key, unique `telegram_id`, unique `username`, role, status.
* `accounts_session`: refresh token hash, previous hash, client, expiry, revocation.
* `profiles_profile`: language and validated reading preferences.
* `events_outboxevent`: audit events waiting for relay to Redis.

### platform

* `articles`: draft / scheduled / published state with check constraints that tie each
  state to its timestamp, `search` generated `tsvector` with a GIN index.
* `categories`, `tags`, `article_tags`, `media`, `article_media`.
* `article_views`: one row per article, visitor and day (unique), aggregated for charts.
* `bookmarks`, `reading_history`: composite keys `(user_id, article_id)`.
* `tickets`, `ticket_messages`, `attachments`: number from a sequence, internal notes
  flagged on the message.
* `site_profile` (single row), `experiences`, `education`, `skills`, `projects`, `links`.
* `settings`: validated JSON documents for content protection.
* `notification_outbox`, `activity_logs`, `system_events`.

## Rules

* Every list endpoint is paginated and backed by an index that matches its ordering.
* Multi-table writes run in one transaction.
* List queries aggregate child rows in SQL; repositories never query inside a loop.
* Pools: `pgxpool` in Go (`DB_MAX_CONNS`), psycopg's pool in Django.
* Migrations run in one-shot containers before the services start.
* Migrations are forward-only in production. Rolling back means restoring a backup.
