# Architecture

This document is the contract the code is built against. When code and this file
disagree, one of them is a bug.

## 1. System overview

```mermaid
flowchart LR
  subgraph clients[Clients]
    TG[Telegram client]
    BR[Browser / PWA]
    AD[Administrator browser]
  end

  subgraph edge[Published ports]
    WEB["miniapp nginx<br/>WEB_PORT"]
    ADM["admin nginx<br/>ADMIN_WEB_PORT"]
  end

  subgraph backend[Internal Docker network]
    DJ["identity (Django + DRF)<br/>DJANGO_PORT"]
    DW[identity-worker]
    GO["platform (Go + Gin)<br/>GO_API_PORT"]
    GW[platform-worker]
    BOT["bot (aiogram)<br/>BOT_WEBHOOK_PORT"]
    BK[backup]
    PG[(PostgreSQL)]
    RD[(Redis)]
    MS[(Media storage<br/>local or S3)]
  end

  TG -->|webhook| WEB
  TG -->|Mini App| WEB
  BR --> WEB
  AD --> ADM
  WEB -->|/identity/| DJ
  WEB -->|/api/| GO
  WEB -->|/telegram/webhook| BOT
  ADM -->|/identity/| DJ
  ADM -->|/api/| GO
  GO -->|internal HTTP| DJ
  BOT -->|internal HTTP| DJ
  DJ --> PG
  GO --> PG
  GW --> PG
  DW --> PG
  DJ --> RD
  GO --> RD
  DW -->|events stream| RD
  RD -->|events stream| GW
  GW -->|notifications stream| RD
  RD -->|notifications stream| BOT
  GO --> MS
  BK -->|pg_dump| PG
  BOT -->|Bot API| TG
```

## 2. Service boundaries

| Component | Path | Owns | Never does |
| --- | --- | --- | --- |
| Identity API (Django/DRF) | `services/identity` | users, roles, permissions, sessions, tokens, account status, reading preferences, Telegram identity verification | articles, tickets, statistics about content |
| Platform API (Go/Gin) | `services/go-api` | articles, taxonomy, media, bookmarks, history, tickets, site content, links, activity log, health aggregation, dashboard | issue tokens, store user records or credentials |
| Platform worker (Go) | `services/go-api/cmd/worker` | scheduled publishing, notification outbox relay, event ingestion, orphan cleanup | serve HTTP traffic |
| Bot (aiogram) | `services/bot` | Telegram conversation, message delivery | touch PostgreSQL directly |
| Mini App | `apps/miniapp` | user-facing UI, PWA | contain admin code or admin routes |
| Admin | `apps/admin` | administration UI | share a session with the Mini App |
| Backup | `services/backup` | scheduled dumps, retention, restore tooling | serve HTTP traffic |

### Dependency direction

HTTP dependencies point one way only: **bot → identity**, **platform → identity**.
Django never calls Go over HTTP. Anything Django must tell the platform (audit
entries, errors) goes through a transactional outbox and a Redis stream, so there
is no cycle and no lost audit entry when one side is down.

## 3. Repository structure

```
apps/
  miniapp/            React Mini App + PWA (own package.json, own build)
  admin/              React admin dashboard (own package.json, own build)
services/
  identity/           Django + DRF
  go-api/
    cmd/              api, worker, migrate
    internal/         config handlers services repositories models middleware
                      routes validators workers
    migrations/       embedded SQL migrations
    pkg/              reusable, domain-free helpers
    api/openapi.yaml  OpenAPI contract, checked against the real routes in tests
  bot/                aiogram 3
  backup/             pg_dump scheduler, restore and verification scripts
deploy/               PostgreSQL bootstrap, reverse proxy examples
docs/                 generated OpenAPI for identity
tests/e2e/            tests of the whole stack, with a stand-in for Telegram
compose*.yml          base, development and HTTPS overlays
```

## 4. Authentication contract

### Tokens

* Django is the only issuer. Go only verifies.
* Access token: JWT, HS256 with `JWT_SECRET_KEY`, lifetime 10 minutes by default,
  held in memory by the frontends.
* Refresh token: 256-bit random value, stored as SHA-256 in `identity.accounts_session`,
  delivered only as an `HttpOnly` cookie, rotated on every use. Presenting an already
  rotated token revokes the whole session (reuse detection).

| Claim | Meaning |
| --- | --- |
| `iss`, `aud` | `identity`, `platform` |
| `sub` | user UUID |
| `sid` | session UUID |
| `client` | `miniapp` or `admin` |
| `role` | `user`, `support_manager`, `editor`, `admin`, `super_admin` |
| `perms` | permission codes. **Always empty for `client=miniapp`**, so a staff member's Mini App token cannot reach the admin API |
| `name`, `username` | display values used for watermarks |
| `iat`, `exp`, `iat_ms` | issue time, expiry, issue time in milliseconds |

Django alone maps roles to permissions. Go checks permission codes and knows
nothing about what a role implies.

### Revocation

Access tokens are short-lived, but blocking must be immediate. Django writes:

* `auth:revoked:user:<uuid>` = Unix ms. Tokens with a smaller `iat_ms` are invalid.
* `auth:revoked:sid:<uuid>` = `1`.

Keys live slightly longer than an access token. Go checks both on every
authenticated request and **fails closed** (503) if Redis cannot answer.

### Sign-in flows

```mermaid
sequenceDiagram
  participant W as Mini App
  participant D as Django
  participant G as Go
  W->>D: POST /identity/v1/auth/telegram/miniapp {init_data}
  D->>D: HMAC check with key derived from bot token, auth_date age, status
  D-->>W: access token + HttpOnly refresh cookie
  W->>G: GET /api/v1/... Authorization: Bearer
  G->>G: verify signature, iss, aud, exp, revocation
  G-->>W: data the caller may see
```

* **Inside Telegram**: raw `initData` is verified server-side. The numeric Telegram
  ID is read only from the verified payload.
* **Normal browser**: public content works anonymously; signing in uses the
  Telegram Login Widget, whose signature is verified server-side.
* **Admin**: username and password (Argon2id) with per-account and per-IP lockout.

Refresh and logout rely on a cookie, so they additionally require the
`X-Requested-With: platform` header and a matching `Origin`. All other endpoints
use a bearer header and are not exposed to CSRF.

### Service-to-service

Internal endpoints live under `/internal/v1/` on Django. Callers send
`X-Service-Name` and `Authorization: Bearer <token>`; each caller has its own token
(`INTERNAL_TOKEN_PLATFORM`, `INTERNAL_TOKEN_BOT`) and an allow-list of endpoints.
The published nginx servers have no route to `/internal/`.

## 5. Asynchronous contracts

Both streams carry one field, `data`, holding JSON. Delivery is at least once and
consumers are idempotent on `id`.

**`platform:events`** (identity, bot → platform worker)

```json
{"id":"uuid","kind":"audit","occurred_at":"RFC3339","actor_id":"uuid|null","actor_name":"",
 "action":"user.blocked","resource_type":"user","resource_id":"uuid","ip":"","metadata":{}}
{"id":"uuid","kind":"system","occurred_at":"RFC3339","level":"error","source":"identity",
 "message":"","metadata":{}}
```

**`platform:notifications`** (platform worker, backup → bot)

```json
{"id":"uuid","type":"ticket.answered","recipient":{"kind":"user","user_id":"uuid"},
 "payload":{"ticket_id":"uuid","number":"T-2026-000001","subject":""}}
```

`recipient.kind` is `admin` (sent to `TELEGRAM_ADMIN_ID`) or `user`. Types:
`ticket.created`, `ticket.user_message`, `ticket.assigned`, `ticket.answered`,
`ticket.status_changed`, `backup.failed`.

Go writes notifications to `platform.notification_outbox` in the same transaction as
the ticket change; the worker relays them. A crash cannot lose a notification.

## 6. Content access

| Visibility | Anonymous | Signed in | Staff preview |
| --- | --- | --- | --- |
| `public` | full | full | full |
| `members` | card only, `locked: true`, no body | full | full |
| `private` | 404, not listed | 404, not listed | full (admin API) |

The decision is made in the Go service layer before the body is loaded. Article
images are never served from a static directory: bodies store
`/api/v1/media/<id>`, and Go rewrites those into expiring HMAC-signed URLs when it
delivers a body the caller may read. Ticket attachments need a bearer token plus
an ownership or permission check.

Copy deterrence (selection, context menu, shortcuts, visible per-user watermark) is
deterrence only. See `SECURITY.md`.

## 7. Decisions

| # | Decision | Why |
| --- | --- | --- |
| 1 | One PostgreSQL database, two schemas, one login role per service | Clear ownership enforced by the database, one backup, no distributed transactions needed |
| 2 | Go stores user UUIDs without a cross-schema foreign key | A foreign key would couple the two migration histories. Users are blocked, never deleted, so references cannot dangle |
| 3 | HS256 shared secret | The specification names `JWT_SECRET_KEY`. Trade-off: Go could technically mint tokens. Both services are in the same trust zone |
| 4 | Public site content (biography, projects, links) lives in Go | It is content, not identity. `profiles` in Django holds user profiles and preferences |
| 5 | Three visibilities instead of two | "Exclusive" articles need a state between public and hidden. `private` remains staff-only |
| 6 | Bot has no database access | The bot would otherwise duplicate the user table. PostgreSQL is reached through Django |
| 7 | Each nginx serves its SPA and proxies the APIs on the same origin | No CORS in the default deployment and first-party cookies |
| 8 | Price is a nullable display field | No payment, unlocking or order concepts exist anywhere |
| 9 | CKEditor 5 self-hosted under GPL-2.0-or-later | Open-source features only, so `apps/admin` is GPL-2.0-or-later. A commercial key can be supplied with `CKEDITOR_LICENSE_KEY` |
| 10 | Mini App and bot in Uzbek and English, admin in Uzbek | Readers get their Telegram language and can switch it. The admin has one audience, the owner's team |
| 11 | Each backup is restored into a scratch database before it counts | A dump that was never restored proves nothing |
| 12 | HTTPS ends in a proxy in front of the stack, with an optional Caddy overlay | Works with or without an existing web server, and no domain is written in the code |
