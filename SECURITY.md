# Security

## Reporting a problem

Write to the owner privately, through the bot or a GitHub security advisory. Please do
not open a public issue.

## What protects what

| Risk | Protection |
| --- | --- |
| Forged Telegram identity | `initData` and Login Widget signatures are verified in Django with the bot token, and expire (`TELEGRAM_INIT_DATA_MAX_AGE_SECONDS`). A Telegram ID sent by a browser is never read |
| Stolen access token | Lives 10 minutes, kept in memory only, checked against revocations on every request |
| Stolen refresh token | `HttpOnly`, `Secure`, `SameSite` cookie, stored hashed, replaced on each use. Using an old one closes the session |
| Cross-site requests | Cookie endpoints need a custom header and an `Origin` listed in `CSRF_TRUSTED_ORIGINS`. Everything else needs a bearer token |
| Password guessing | Argon2id. In 15 minutes: 5 failures per name and address, 20 per address, 50 per name |
| Too much access | Roles are mapped to permissions in Django, Go checks them on each route. Hiding a button in the interface is only a convenience. Nobody can act on someone of equal or higher rank, except super admins |
| Mini App token used for administration | Tokens issued to the Mini App never carry permissions, and its nginx has no route to the admin API |
| Reading locked articles | Decided in Go before the body is loaded. Guests get no body for members-only articles, and 404 for private ones |
| Media and attachments | No static directory. Images need an expiring signed address; attachments need the ticket's owner or a permission |
| Malicious uploads | Size limits, the real type is read from the content and must be on the list, names are never used as paths, and files are served with `nosniff` and, for attachments, as downloads |
| Script injection | Article HTML is cleaned when saved, again in the browser, and a Content-Security-Policy blocks inline scripts |
| SQL injection | Parameterized queries only (pgx, Django ORM) |
| Floods | Rate limits per person or address in both APIs and in the bot |
| Break-in to one service | Separate database roles that cannot read each other's schema, one internal token per caller, read-only containers without root or capabilities |
| Exposed databases | PostgreSQL and Redis are on an internal Docker network and publish no ports |
| Forged addresses | nginx accepts `X-Forwarded-For` only from `REAL_IP_FROM` and overwrites it for the services |
| Lost traces | Sign-ins, publishing, blocking, ticket work and setting changes are in the activity log with actor and address |

Blocking an account ends its sessions immediately. If Redis cannot answer, protected
requests are refused, not allowed.

## Copy protection is a deterrent

Protected articles disable selection, the context menu and copy shortcuts, and can show a
watermark with the reader's name. This discourages casual copying and helps trace a
leak. **It cannot stop anyone who is allowed to read the text**: they can use developer
tools, the network response, a screenshot or a camera. Text that must not leave a
circle of people should be `members` or `private`, not merely protected.

The deterrents apply only to the article text. Screen readers, zoom, keyboard navigation
and developer tools keep working on purpose.

## Secrets

* `scripts/generate-env.sh` creates different random secrets, readable only by you.
  `.env` is ignored by git.
* Services refuse to start when a secret is missing or shorter than 32 characters.
* To replace a secret, edit `.env` and run `docker compose up -d`:

| Secret | Effect of replacing it |
| --- | --- |
| `JWT_SECRET_KEY` | access tokens become invalid and are renewed by themselves |
| `DJANGO_SECRET_KEY`, `INTERNAL_TOKEN_*`, `TELEGRAM_WEBHOOK_SECRET` | none for users |
| `MEDIA_SIGNING_KEY` | open pages must be reloaded to show images |
| `TELEGRAM_BOT_TOKEN` | revoke the old one in @BotFather first |
| `REDIS_PASSWORD` | none |
| Database passwords | also run `ALTER ROLE … PASSWORD …` in PostgreSQL, because the setup script runs only once |

## Accepted trade-offs

* Django and Go share one JWT secret (HS256), so Go could technically create tokens.
* `style-src 'unsafe-inline'` stays, because CKEditor and reading preferences set inline
  styles. Scripts have no such exception.
* The ticket number is sequential. It is never enough to open a ticket.
