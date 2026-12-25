# Deployment

One Linux server with 2 CPU cores, 4 GB of memory and 20 GB of disk is enough to start.
It needs Docker Engine with Compose 2.24 or newer, and two names that point to it, for
example `app.example.com` and `admin.example.com`. A fixed IP address is not required, a
DNS name that follows the server is.

## 1. Telegram

In [@BotFather](https://t.me/BotFather):

1. `/newbot`: keep the token and the username.
2. `/setdomain`: choose the bot and enter the website's name (`app.example.com`).
   Without it, "Sign in with Telegram" does not work in an ordinary browser.
3. Optional, `/newapp` or *Bot Settings → Menu Button*. The bot sets its own menu button
   at startup, so nothing is needed there.

Find your numeric Telegram ID, for example with [@userinfobot](https://t.me/userinfobot),
and send your bot `/start`: Telegram does not let a bot write to you first.

## 2. Configuration

```bash
git clone https://github.com/axrorback/axrorcloudbot.git && cd axrorcloudbot
scripts/generate-env.sh
```

Then set in `.env`:

| Variable | Value |
| --- | --- |
| `PUBLIC_WEB_URL`, `PUBLIC_ADMIN_URL` | the two addresses, with `https://` and no slash at the end |
| `CSRF_TRUSTED_ORIGINS` | the same two, separated by a comma |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_BOT_USERNAME`, `TELEGRAM_ADMIN_ID` | from step 1 |
| `BACKUP_STORAGE_PATH` | a directory on another disk, if there is one |
| `TZ` | time zone of the backup schedule |

All ports are variables too. Services check the configuration when they start and name
every value that is missing or unsafe. Keep a copy of `.env` in a password manager: a
backup does not contain it.

## 3. HTTPS

Choose one.

**The server has no web server yet.** The overlay adds Caddy, which obtains and renews
certificates. Ports 80 and 443 must be open.

```bash
docker compose -f compose.yml -f compose.https.yml up -d --build --wait
```

To avoid repeating the files, add `COMPOSE_FILE=compose.yml:compose.https.yml` to `.env`.
The commands below assume that.

**The server already runs nginx or another proxy.** Start the stack alone and point the
proxy at it:

```bash
docker compose up -d --build --wait
```

Use [`deploy/reverse-proxy/nginx.conf.example`](deploy/reverse-proxy/nginx.conf.example).
Any proxy works if it

* overwrites `X-Forwarded-For` with the visitor's address and sets `X-Forwarded-Proto: https`;
* passes the `Host` header on;
* allows request bodies up to 80 MB.

The stack listens on `127.0.0.1` only (`WEB_BIND_ADDRESS`). If the proxy is on another
machine, change that, put the proxy's address in `REAL_IP_FROM`, and let the firewall
admit only the proxy.

## 4. First account

```bash
docker compose exec identity python manage.py create_superadmin owner --telegram-id 123456789
```

`--telegram-id` joins the account to your Telegram account. Sign in at the admin address
and fill in the profile, links and first article. Add colleagues under *Jamoa*.

## 5. Check

* Admin → *Tizim holati* shows every service as working.
* `/start` in the bot brings the menu, and its buttons open the Mini App.
* A test request from another Telegram account reaches you as a message.
* `docker compose exec -u postgres backup backup-now` ends with `backup finished`.
* Only 80, 443 and SSH answer from outside: `nmap <server>`.

## Updating

```bash
docker compose exec -u postgres backup backup-now
git pull
docker compose up -d --build --wait
docker image prune -f
```

Migrations run in their own containers before the services start. If one fails, the new
services do not start; read `docker compose logs platform-migrate identity-migrate`.
Going back to an older version after a migration means restoring the backup, see
[BACKUP_RESTORE.md](BACKUP_RESTORE.md). Expect the site to be
unavailable for some seconds, as each service has one instance.

## Monitoring and logs

* Every service writes JSON lines with a `request_id`, which is also in error answers:
  `docker compose logs --since 1h platform | grep <request_id>`. Files rotate at 5 × 10 MB.
* Errors also appear in the admin under *Tizim holati*, next to CPU, memory, disk,
  database size and the state of the last backup.
* Failed backups are reported in Telegram.
* For an outside check, watch `https://<app>/api/v1/home` with any uptime service. It
  answers 200 only when nginx, the platform API and PostgreSQL work.
* `docker compose ps` shows health. Containers that crash are restarted.

## Media in S3 or MinIO

Set `MEDIA_STORAGE=s3` and the `S3_*` variables. The bucket must be private, because
access is decided by the platform. Existing local files are not moved: copy the content of
the `media` volume into the bucket with the same names first, for example with `rclone copy`.

## Problems

| What you see | Reason |
| --- | --- |
| A service restarts with `invalid configuration` | the log lists the variables to fix |
| The bot does not answer | `docker compose logs bot`; `PUBLIC_WEB_URL` must be reachable from the internet with a valid certificate |
| Signing in returns 403 | the address in the browser is not in `CSRF_TRUSTED_ORIGINS` |
| The Telegram button is missing or says "Bot domain invalid" | `/setdomain`, or a wrong `TELEGRAM_BOT_USERNAME` |
| All visitors share one address in the log | `REAL_IP_FROM` does not include the proxy |
| Password sign-in is refused with 429 | too many failures; wait 15 minutes |
