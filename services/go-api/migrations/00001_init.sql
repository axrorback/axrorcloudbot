-- +goose Up
-- Every table lives in the schema named by the role's search_path ("platform").
-- user_id / author_id / actor_id columns hold identity.accounts_user.id. There is
-- no foreign key on purpose, see DATABASE.md.

CREATE TABLE categories (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name        text NOT NULL CHECK (length(name) BETWEEN 1 AND 80),
    slug        text NOT NULL UNIQUE,
    description text NOT NULL DEFAULT '',
    position    integer NOT NULL DEFAULT 0,
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE tags (
    id         uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    name       text NOT NULL CHECK (length(name) BETWEEN 1 AND 50),
    slug       text NOT NULL UNIQUE,
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE media (
    id            uuid PRIMARY KEY,
    kind          text NOT NULL CHECK (kind IN ('image', 'video', 'audio')),
    storage_key   text NOT NULL UNIQUE,
    original_name text NOT NULL,
    mime_type     text NOT NULL,
    size_bytes    bigint NOT NULL CHECK (size_bytes > 0),
    width         integer,
    height        integer,
    uploaded_by   uuid NOT NULL,
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX media_created_idx ON media (created_at DESC, id);

CREATE TABLE articles (
    id               uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    title            text NOT NULL CHECK (length(title) BETWEEN 1 AND 200),
    slug             text NOT NULL UNIQUE,
    excerpt          text NOT NULL DEFAULT '' CHECK (length(excerpt) <= 500),
    content_html     text NOT NULL DEFAULT '',
    content_text     text NOT NULL DEFAULT '',
    toc              jsonb NOT NULL DEFAULT '[]',
    cover_media_id   uuid REFERENCES media (id) ON DELETE RESTRICT,
    category_id      uuid REFERENCES categories (id) ON DELETE RESTRICT,
    author_id        uuid NOT NULL,
    status           text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'scheduled', 'published')),
    visibility       text NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'members', 'private')),
    featured         boolean NOT NULL DEFAULT false,
    protected        boolean NOT NULL DEFAULT true,
    price_amount     numeric(12, 2) CHECK (price_amount >= 0),
    price_currency   text CHECK (price_currency ~ '^[A-Z]{3}$'),
    reading_minutes  integer NOT NULL DEFAULT 1 CHECK (reading_minutes > 0),
    reading_override boolean NOT NULL DEFAULT false,
    seo_title        text NOT NULL DEFAULT '',
    seo_description  text NOT NULL DEFAULT '',
    seo_keywords     text NOT NULL DEFAULT '',
    view_count       bigint NOT NULL DEFAULT 0,
    version          integer NOT NULL DEFAULT 1,
    published_at     timestamptz,
    scheduled_at     timestamptz,
    created_at       timestamptz NOT NULL DEFAULT now(),
    updated_at       timestamptz NOT NULL DEFAULT now(),
    -- search_card covers what anyone may see, search_full also the body. Keeping them
    -- apart stops visitors from probing the text of members-only articles.
    search_card      tsvector GENERATED ALWAYS AS (
        setweight(to_tsvector('simple', title), 'A') || setweight(to_tsvector('simple', excerpt), 'B')) STORED,
    search_full      tsvector GENERATED ALWAYS AS (
        setweight(to_tsvector('simple', title), 'A') || setweight(to_tsvector('simple', excerpt), 'B') ||
        setweight(to_tsvector('simple', left(content_text, 200000)), 'C')) STORED,
    CONSTRAINT price_is_complete CHECK ((price_amount IS NULL) = (price_currency IS NULL)),
    CONSTRAINT published_has_date CHECK (status <> 'published' OR published_at IS NOT NULL),
    CONSTRAINT scheduled_has_date CHECK ((status = 'scheduled') = (scheduled_at IS NOT NULL))
);
CREATE INDEX articles_feed_idx ON articles (published_at DESC, id DESC) WHERE status = 'published' AND visibility <> 'private';
CREATE INDEX articles_featured_idx ON articles (published_at DESC) WHERE status = 'published' AND featured;
CREATE INDEX articles_category_idx ON articles (category_id);
CREATE INDEX articles_admin_idx ON articles (updated_at DESC, id);
CREATE INDEX articles_due_idx ON articles (scheduled_at) WHERE status = 'scheduled';
CREATE INDEX articles_search_card_idx ON articles USING gin (search_card);
CREATE INDEX articles_search_full_idx ON articles USING gin (search_full);
CREATE INDEX articles_cover_idx ON articles (cover_media_id);

CREATE TABLE article_tags (
    article_id uuid NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
    tag_id     uuid NOT NULL REFERENCES tags (id) ON DELETE CASCADE,
    PRIMARY KEY (article_id, tag_id)
);
CREATE INDEX article_tags_tag_idx ON article_tags (tag_id);

CREATE TABLE article_media (
    article_id uuid NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
    media_id   uuid NOT NULL REFERENCES media (id) ON DELETE RESTRICT,
    PRIMARY KEY (article_id, media_id)
);
CREATE INDEX article_media_media_idx ON article_media (media_id);

CREATE TABLE article_views (
    article_id uuid NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
    day        date NOT NULL DEFAULT (now() AT TIME ZONE 'utc')::date,
    visitor    text NOT NULL,
    user_id    uuid,
    PRIMARY KEY (article_id, day, visitor)
);
CREATE INDEX article_views_day_idx ON article_views (day, article_id);

CREATE TABLE bookmarks (
    user_id    uuid NOT NULL,
    article_id uuid NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, article_id)
);
CREATE INDEX bookmarks_user_idx ON bookmarks (user_id, created_at DESC);
CREATE INDEX bookmarks_article_idx ON bookmarks (article_id);

CREATE TABLE reading_history (
    user_id       uuid NOT NULL,
    article_id    uuid NOT NULL REFERENCES articles (id) ON DELETE CASCADE,
    progress      smallint NOT NULL DEFAULT 0 CHECK (progress BETWEEN 0 AND 100),
    first_read_at timestamptz NOT NULL DEFAULT now(),
    last_read_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, article_id)
);
CREATE INDEX reading_history_user_idx ON reading_history (user_id, last_read_at DESC);
CREATE INDEX reading_history_article_idx ON reading_history (article_id);

CREATE SEQUENCE ticket_number_seq;
CREATE TABLE tickets (
    id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    number          text NOT NULL UNIQUE
                    DEFAULT 'T-' || to_char(now(), 'YYYY') || '-' || lpad(nextval('ticket_number_seq')::text, 6, '0'),
    user_id         uuid NOT NULL,
    subject         text NOT NULL CHECK (length(subject) BETWEEN 1 AND 200),
    category        text NOT NULL CHECK (category IN ('programming', 'django_python', 'go', 'devops', 'infrastructure',
                                                     'collaboration', 'app_issue', 'general', 'other')),
    status          text NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_review', 'in_progress', 'waiting_for_user',
                                                                 'answered', 'closed', 'rejected')),
    priority        text NOT NULL DEFAULT 'normal' CHECK (priority IN ('low', 'normal', 'high', 'urgent')),
    assigned_to     uuid,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    last_message_at timestamptz NOT NULL DEFAULT now(),
    closed_at       timestamptz
);
CREATE INDEX tickets_user_idx ON tickets (user_id, last_message_at DESC);
CREATE INDEX tickets_queue_idx ON tickets (last_message_at DESC, id);
CREATE INDEX tickets_status_idx ON tickets (status, last_message_at DESC);
CREATE INDEX tickets_assigned_idx ON tickets (assigned_to) WHERE assigned_to IS NOT NULL;

CREATE TABLE ticket_messages (
    id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    ticket_id   uuid NOT NULL REFERENCES tickets (id) ON DELETE CASCADE,
    author_id   uuid NOT NULL,
    author_kind text NOT NULL CHECK (author_kind IN ('user', 'staff', 'event')),
    body        text NOT NULL,
    internal    boolean NOT NULL DEFAULT false,
    created_at  timestamptz NOT NULL DEFAULT clock_timestamp(),
    CONSTRAINT users_write_no_internal_notes CHECK (NOT (internal AND author_kind = 'user'))
);
CREATE INDEX ticket_messages_ticket_idx ON ticket_messages (ticket_id, created_at, id);

CREATE TABLE attachments (
    id            uuid PRIMARY KEY,
    message_id    uuid NOT NULL REFERENCES ticket_messages (id) ON DELETE CASCADE,
    storage_key   text NOT NULL UNIQUE,
    original_name text NOT NULL,
    mime_type     text NOT NULL,
    size_bytes    bigint NOT NULL CHECK (size_bytes > 0),
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX attachments_message_idx ON attachments (message_id);

CREATE TABLE site_profile (
    singleton         boolean PRIMARY KEY DEFAULT true CHECK (singleton),
    full_name         text NOT NULL DEFAULT '',
    headline          text NOT NULL DEFAULT '',
    bio_html          text NOT NULL DEFAULT '',
    avatar_media_id   uuid REFERENCES media (id) ON DELETE RESTRICT,
    location          text NOT NULL DEFAULT '',
    email             text NOT NULL DEFAULT '',
    telegram_username text NOT NULL DEFAULT '',
    website           text NOT NULL DEFAULT '',
    updated_at        timestamptz NOT NULL DEFAULT now()
);
INSERT INTO site_profile DEFAULT VALUES;

CREATE TABLE experiences (
    id          uuid PRIMARY KEY,
    position    integer NOT NULL,
    company     text NOT NULL,
    title       text NOT NULL,
    location    text NOT NULL DEFAULT '',
    url         text NOT NULL DEFAULT '',
    started_on  date NOT NULL,
    ended_on    date,
    description text NOT NULL DEFAULT '',
    CHECK (ended_on IS NULL OR ended_on >= started_on)
);

CREATE TABLE education (
    id          uuid PRIMARY KEY,
    position    integer NOT NULL,
    institution text NOT NULL,
    degree      text NOT NULL DEFAULT '',
    field       text NOT NULL DEFAULT '',
    start_year  integer NOT NULL CHECK (start_year BETWEEN 1950 AND 2100),
    end_year    integer CHECK (end_year BETWEEN start_year AND 2100),
    description text NOT NULL DEFAULT ''
);

CREATE TABLE skills (
    id       uuid PRIMARY KEY,
    position integer NOT NULL,
    name     text NOT NULL,
    kind     text NOT NULL CHECK (kind IN ('language', 'technology', 'skill')),
    level    smallint CHECK (level BETWEEN 1 AND 5)
);

CREATE TABLE projects (
    id             uuid PRIMARY KEY,
    position       integer NOT NULL,
    title          text NOT NULL,
    summary        text NOT NULL DEFAULT '',
    url            text NOT NULL DEFAULT '',
    repo_url       text NOT NULL DEFAULT '',
    technologies   text[] NOT NULL DEFAULT '{}',
    image_media_id uuid REFERENCES media (id) ON DELETE RESTRICT,
    featured       boolean NOT NULL DEFAULT false,
    created_at     timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE links (
    id          uuid PRIMARY KEY,
    position    integer NOT NULL,
    title       text NOT NULL,
    url         text NOT NULL,
    kind        text NOT NULL CHECK (kind IN ('github', 'linkedin', 'website', 'telegram', 'youtube', 'x',
                                             'instagram', 'project', 'other')),
    description text NOT NULL DEFAULT '',
    created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE settings (
    key        text PRIMARY KEY,
    value      jsonb NOT NULL,
    updated_by uuid,
    updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE notification_outbox (
    id         uuid PRIMARY KEY,
    payload    jsonb NOT NULL,
    created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE INDEX notification_outbox_created_idx ON notification_outbox (created_at);

CREATE TABLE activity_logs (
    id            uuid PRIMARY KEY,
    actor_id      uuid,
    actor_name    text NOT NULL DEFAULT '',
    action        text NOT NULL,
    resource_type text NOT NULL DEFAULT '',
    resource_id   text NOT NULL DEFAULT '',
    ip            inet,
    metadata      jsonb NOT NULL DEFAULT '{}',
    created_at    timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX activity_logs_created_idx ON activity_logs (created_at DESC, id);
CREATE INDEX activity_logs_actor_idx ON activity_logs (actor_id, created_at DESC);
CREATE INDEX activity_logs_action_idx ON activity_logs (action text_pattern_ops, created_at DESC);

CREATE TABLE system_events (
    id         uuid PRIMARY KEY,
    level      text NOT NULL CHECK (level IN ('info', 'warning', 'error')),
    source     text NOT NULL,
    message    text NOT NULL,
    metadata   jsonb NOT NULL DEFAULT '{}',
    created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX system_events_created_idx ON system_events (created_at DESC, id);
CREATE INDEX system_events_level_idx ON system_events (level, created_at DESC);

-- +goose Down
DROP TABLE system_events, activity_logs, notification_outbox, settings, links, projects, skills, education,
    experiences, site_profile, attachments, ticket_messages, tickets, reading_history, bookmarks, article_views,
    article_media, article_tags, articles, media, tags, categories;
DROP SEQUENCE ticket_number_seq;
