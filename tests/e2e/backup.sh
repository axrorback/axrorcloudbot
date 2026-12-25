#!/usr/bin/env bash
# Proves that a backup brings lost data back, and that bad backups are noticed.
# Replaces the data of the running stack: use it only on a test stack.
# Usage: tests/e2e/backup.sh --yes
set -Eeuo pipefail
cd "$(dirname "$0")/../.."
[[ ${1:-} == --yes ]] || { echo "This overwrites the running database. Add --yes on a test stack." >&2; exit 64; }

compose() { docker compose "$@"; }
backup() { compose exec -T -u postgres backup "$@"; }
sql() { compose exec -T -u postgres backup bash -c 'source backup-lib; psql -XAtq -v ON_ERROR_STOP=1 -d "$POSTGRES_DB" -c "$1"' _ "$1"; }
state() { compose exec -T backup jq -r ".$1" /status/status.json; }
pass() { echo "ok - $1"; }
fail() { echo "not ok - $1" >&2; exit 1; }
refuses() { # name, command...
  local name=$1; shift
  if "$@" >/dev/null 2>&1; then fail "$name"; else pass "$name"; fi
}
app=(platform platform-worker identity identity-worker bot)
trap 'compose start "${app[@]}" >/dev/null 2>&1 || true' EXIT

backup backup-now >/dev/null
file=$(state file)
[[ $(state state) == ok && $(state last_verified_at) != null ]] || fail "backup is taken and test-restored"
pass "backup is taken and test-restored ($file)"

counts="SELECT (SELECT count(*) FROM platform.articles), (SELECT count(*) FROM platform.tickets), (SELECT count(*) FROM identity.accounts_user)"
before=$(sql "$counts")
compose stop "${app[@]}" >/dev/null 2>&1
sql "TRUNCATE platform.articles, platform.tickets CASCADE; DROP TABLE platform.activity_logs CASCADE"
[[ $(sql "$counts") != "$before" ]] || fail "test data was destroyed"

refuses "restore asks for --yes" backup backup-restore "$file"
backup backup-restore "$file" --yes >/dev/null
[[ $(sql "$counts") == "$before" ]] || fail "restore brings the rows back"
pass "restore brings the rows back ($before)"

compose up -d --no-build --wait platform identity >/dev/null 2>&1 || fail "services are healthy after the restore"
compose start "${app[@]}" >/dev/null 2>&1
# nginx needs a moment to look up the restarted containers.
for _ in {1..20}; do
  articles=$(compose exec -T miniapp wget -qO- "http://127.0.0.1:8080/api/v1/articles" 2>/dev/null) && break
  sleep 1
done
[[ $articles == *'"items":[{'* ]] || fail "the restored site serves articles"
pass "the restored site serves articles with the application's own database roles"

compose exec -T -u postgres backup bash -c 'cp "/backups/$1" /tmp/bad.dump && printf X | dd of=/tmp/bad.dump bs=1 seek=2000 conv=notrunc status=none && (cd /tmp && sed "s/$1/bad.dump/" "/backups/$1.sha256" >bad.dump.sha256)' _ "$file"
refuses "a damaged file is refused" backup backup-restore /tmp/bad.dump --yes --database damaged_check
[[ $(sql "SELECT count(*) FROM pg_database WHERE datname IN ('damaged_check') OR datname LIKE 'restore_check_%'") == 0 ]] || fail "no scratch database is left"
pass "no scratch database is left"

# Encrypted backup into its own directory, read back with the private key.
backup bash -c '
  set -e; export BACKUP_DIR=/tmp/enc STATUS_DIR=/tmp/enc-status; mkdir -p $BACKUP_DIR $STATUS_DIR
  age-keygen -o /tmp/key 2>/dev/null
  export BACKUP_AGE_RECIPIENT=$(age-keygen -y /tmp/key)
  touch -d "40 days ago" $BACKUP_DIR/${POSTGRES_DB}_old.dump; touch $BACKUP_DIR/${POSTGRES_DB}_recent.dump
  backup-now
  test ! -e $BACKUP_DIR/${POSTGRES_DB}_old.dump; test -e $BACKUP_DIR/${POSTGRES_DB}_recent.dump
  file=$(ls $BACKUP_DIR/*.age); ! pg_restore --list "$file" 2>/dev/null
  ! backup-verify "$file" 2>/dev/null
  BACKUP_AGE_IDENTITY_FILE=/tmp/key backup-verify "$file"' >/dev/null || fail "encryption and retention"
pass "an encrypted backup needs the key, and only expired files are removed"

refuses "a failed backup reports failure" backup env STATUS_DIR=/tmp/enc-status PGOPTIONS=-crole=missing BACKUP_DIR=/tmp/enc backup-now
backup jq -e '.state == "failed" and (.error | contains("pg_dump"))' /tmp/enc-status/status.json >/dev/null || fail "the failure is recorded"
pass "the failure is recorded"
backup rm -rf /tmp/enc /tmp/enc-status /tmp/key /tmp/bad.dump /tmp/bad.dump.sha256
