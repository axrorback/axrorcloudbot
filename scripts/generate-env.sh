#!/usr/bin/env bash
# Creates .env from .env.example with random secrets. Never overwrites a file.
# Usage: scripts/generate-env.sh [--dev] [file]
set -euo pipefail
cd "$(dirname "$0")/.."

dev=false
[[ "${1:-}" == "--dev" ]] && { dev=true; shift; }
out=${1:-.env}
[[ -e $out ]] && { echo "$out already exists, not touching it" >&2; exit 1; }

umask 077
tmp=$(mktemp)
trap 'rm -f "$tmp"' EXIT

random() { openssl rand -hex 32; }
set_value() { # name value
  awk -v k="$1" -v v="$2" 'index($0, k"=")==1 {print k"="v; next} {print}' "$tmp" >"$tmp.new"
  mv "$tmp.new" "$tmp"
}

# Drop trailing comments: docker compose and shells disagree on how to read them.
sed -E 's/^([A-Z0-9_]+=[^#]*[^# ]|[A-Z0-9_]+=) +#.*$/\1/' .env.example >"$tmp"

for name in POSTGRES_PASSWORD IDENTITY_DB_PASSWORD PLATFORM_DB_PASSWORD REDIS_PASSWORD \
  DJANGO_SECRET_KEY JWT_SECRET_KEY MEDIA_SIGNING_KEY INTERNAL_TOKEN_PLATFORM \
  INTERNAL_TOKEN_BOT TELEGRAM_WEBHOOK_SECRET; do
  set_value "$name" "$(random)"
done

if $dev; then
  while IFS='=' read -r key value; do
    [[ $key =~ ^[A-Z0-9_]+$ ]] && set_value "$key" "$value"
  done <.env.development.example
fi

mv "$tmp" "$out"
echo "Created $out. Still to fill in: TELEGRAM_BOT_TOKEN, TELEGRAM_BOT_USERNAME, TELEGRAM_ADMIN_ID, PUBLIC_*_URL."
