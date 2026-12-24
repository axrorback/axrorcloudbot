#!/usr/bin/env bash
# Builds the stack in a separate Compose project, tests it and removes it again.
# Needs Docker and Node 22. Ports 8080, 8081 and 8099 must be free.
set -Eeuo pipefail
cd "$(dirname "$0")/../.."

# Only this script's own values count, not those of the calling shell.
while read -r name; do unset "$name"; done < <(sed -nE 's/^([A-Z0-9_]+)=.*/\1/p' .env.example)

work=$(mktemp -d)
export COMPOSE_PROJECT_NAME=axrorcloud-e2e COMPOSE_ENV_FILES=$work/.env COMPOSE_FILE=compose.yml:tests/e2e/compose.yml
clean() {
  # The backups belong to the container's user, so a container has to delete them.
  docker compose run --rm --no-deps -T --entrypoint sh backup -c 'rm -rf /backups/*' >/dev/null 2>&1 || true
  docker compose down --volumes --remove-orphans >/dev/null 2>&1 || true
  rm -rf "$work" || true
}
trap clean EXIT

scripts/generate-env.sh --dev "$work/.env" >/dev/null
sed -i -e 's/^TELEGRAM_BOT_TOKEN=.*/TELEGRAM_BOT_TOKEN=123456789:AAtest-token-for-automated-tests-only/' \
  -e 's/^TELEGRAM_BOT_USERNAME=.*/TELEGRAM_BOT_USERNAME=axrorcloudbot/' \
  -e 's/^TELEGRAM_ADMIN_ID=.*/TELEGRAM_ADMIN_ID=1000001/' \
  -e "s#^BACKUP_STORAGE_PATH=.*#BACKUP_STORAGE_PATH=$work/backups#" "$work/.env"
set -a
# shellcheck source=/dev/null
source <(grep -E '^TELEGRAM_(BOT_TOKEN|ADMIN_ID)=' "$work/.env")
set +a

[[ ${E2E_SKIP_BUILD:-} == 1 ]] || docker compose build --quiet
docker compose up -d --no-build --wait
docker compose exec -T -e SUPERADMIN_PASSWORD=correct-horse-battery-e2e identity python manage.py create_superadmin e2e-admin

if ! node -e 'require("playwright")' 2>/dev/null; then
  (cd tests/e2e && npm ci --silent && npx playwright install --with-deps chromium)
fi
status=0
node --test --test-concurrency=1 --test-reporter=spec tests/e2e/*.test.mjs || status=1
tests/e2e/backup.sh --yes || status=1
((status == 0)) || docker compose logs --no-color --tail 40 identity platform platform-worker bot backup
exit $status
