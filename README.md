# axrorcloudbot

A personal professional platform: a Telegram bot, a Mini App that is also a public
website and PWA, and a separate admin dashboard.

* **Readers** browse articles, projects and links, adjust how text looks, save
  articles, and send technical questions that become numbered tickets.
* **The owner and staff** write articles in CKEditor 5, answer tickets, manage users
  and roles, and watch the health of the system.
* **Telegram** is the way in: the bot opens the Mini App, tells the owner about new
  tickets and tells people when they get an answer.

There are no payments, no advertising and no financial modules. An article may show a
price; it is text and unlocks nothing.

## Parts

| Path | What | Built with |
| --- | --- | --- |
| `apps/miniapp` | Mini App, website, PWA (Uzbek and English) | React 19, TypeScript, Vite, Tailwind |
| `apps/admin` | Admin dashboard (Uzbek) | React 19, TypeScript, Vite, Tailwind, CKEditor 5 |
| `services/identity` | Users, roles, sessions, Telegram sign-in | Python 3.14, Django, DRF |
| `services/go-api` | Articles, tickets, media, statistics, health | Go, Gin, pgx |
| `services/bot` | Telegram conversation and notifications | Python 3.14, aiogram 3 |
| `services/backup` | Daily verified PostgreSQL backups and restore | pg_dump, age, rclone |

```mermaid
flowchart LR
  T[Telegram] --> B[bot]
  T --> M[Mini App]
  W[Browser] --> M
  S[Staff] --> A[Admin]
  M & A --> D[identity: Django]
  M & A --> G[platform: Go]
  B --> D
  G --> D
  D & G --> P[(PostgreSQL)]
  D & G --> R[(Redis)]
  R --> B
  K[backup] --> P
```

## Run it on your computer

Needs Docker with Compose 2.24 or newer, and a test bot from
[@BotFather](https://t.me/BotFather).

```bash
scripts/generate-env.sh --dev     # writes .env with random secrets
# Fill in TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME and TELEGRAM_ADMIN_ID in .env
docker compose up -d --build --wait
docker compose exec identity python manage.py create_superadmin owner
```

* Website: <http://localhost:8080>
* Admin: <http://localhost:8081>, with the account you just created

Use `localhost`, not `127.0.0.1`: sign-in only accepts the addresses in
`CSRF_TRUSTED_ORIGINS`. The bot uses long polling here. Telegram opens Mini Apps only
over HTTPS, so on a development machine the bot's buttons need an HTTPS tunnel to port
8080 set as `PUBLIC_WEB_URL`.

The database starts empty. Fill in the profile, links and articles in the admin.

## Production

[DEPLOYMENT.md](DEPLOYMENT.md) covers a server from start to finish, with HTTPS.

## Documents

| File | Read it for |
| --- | --- |
| [ARCHITECTURE.md](ARCHITECTURE.md) | service boundaries, how services talk, decisions and reasons |
| [API.md](API.md) | endpoints, access rules, error format, OpenAPI files |
| [DATABASE.md](DATABASE.md) | schemas, ownership, migrations |
| [SECURITY.md](SECURITY.md) | what protects what, and the limits of copy protection |
| [DEPLOYMENT.md](DEPLOYMENT.md) | servers, HTTPS, updates, monitoring |
| [BACKUP_RESTORE.md](BACKUP_RESTORE.md) | backups, encryption, off-site copies, restoring |
| [CONTRIBUTING.md](CONTRIBUTING.md) | local development, tests, conventions |

## Licence

`apps/admin` includes CKEditor 5 under its open-source terms and is therefore licensed
under [GPL-2.0-or-later](apps/admin/LICENSE). To license the admin differently, buy a
CKEditor licence and set `CKEDITOR_LICENSE_KEY`. The other parts do not contain CKEditor
and have no licence yet, so all rights are reserved.
