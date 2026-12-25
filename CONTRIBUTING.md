# Contributing

Read [ARCHITECTURE.md](ARCHITECTURE.md) first. It says which service owns what; a change
that moves a boundary changes that file too.

## Setup

Python 3.14 with [uv](https://docs.astral.sh/uv/), Go 1.27, Node 22 and Docker.

```bash
scripts/generate-env.sh --dev     # then fill in the TELEGRAM_* values
docker compose -f compose.yml -f compose.dev.yml up -d --build --wait
```

The overlay publishes PostgreSQL, Redis and both APIs on `127.0.0.1`. For quick work on the
interface, `cd apps/miniapp && npm ci && npm run dev` (port 5173, admin 5174) uses the APIs of
that stack.

## Tests

| Where | Command | Needs |
| --- | --- | --- |
| `services/identity` | `uv run pytest`, `uv run ruff check .`, `uv run ruff format --check .` | PostgreSQL, Redis |
| `services/bot` | the same | Redis |
| `services/go-api` | `go test -race ./...`, `go vet ./...` | PostgreSQL, Redis; database tests are skipped without them |
| `apps/*` | `npm test`, `npm run lint`, `npm run build` | nothing |
| everything together | `tests/e2e/run.sh` | Docker, Node; ports 8080, 8081 and 8099 free |

The variables for the first three are in [`.github/workflows/ci.yml`](.github/workflows/ci.yml).
Use a separate PostgreSQL for them, never one with data you need:

```bash
docker run -d --name testpg -e POSTGRES_PASSWORD=test -e POSTGRES_DB=platform -p 5432:5432 postgres:17-trixie
docker run -d --name testredis -p 6379:6379 redis:8-trixie
```

`tests/e2e/run.sh` creates its own Compose project with a stand-in for Telegram and removes
it afterwards. It covers forged sign-ins, access to articles, tickets and files, roles, both
sites in a browser, and backup with restore.

## Conventions

* Code, comments and documents are in English; texts for people go through
  `apps/miniapp/src/i18n`, `services/bot/bot/texts.py`, and, for the Uzbek-only admin,
  `apps/admin/src/lib/labels.ts`.
* Handlers read the request and write the answer. Rules live in services, SQL in
  repositories.
* New endpoint: check a permission on the server, describe it in OpenAPI
  (`services/go-api/api/openapi.yaml` by hand, a test compares it with the routes;
  `uv run python manage.py spectacular --file ../../docs/openapi/identity.yaml` for Django),
  and test that a stranger is refused.
* New variable: add it to `.env.example` and `compose.yml`, and validate it at startup.
* Migrations: `python manage.py makemigrations` in Django, a new numbered file in
  `services/go-api/migrations`. Never edit one that has been released.
* Never commit `.env`, tokens or real user data.
