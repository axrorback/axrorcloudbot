#!/bin/sh
# Runs once, when the database volume is empty. Creates one login role and one
# schema per service. Neither service can read the other's schema.
set -eu

: "${IDENTITY_DB_USER:?}" "${IDENTITY_DB_PASSWORD:?}" "${PLATFORM_DB_USER:?}" "${PLATFORM_DB_PASSWORD:?}"

psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" \
  -v db="$POSTGRES_DB" \
  -v identity_user="$IDENTITY_DB_USER" -v identity_password="$IDENTITY_DB_PASSWORD" \
  -v platform_user="$PLATFORM_DB_USER" -v platform_password="$PLATFORM_DB_PASSWORD" <<'SQL'
CREATE ROLE :"identity_user" LOGIN PASSWORD :'identity_password' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE ROLE :"platform_user" LOGIN PASSWORD :'platform_password' NOSUPERUSER NOCREATEDB NOCREATEROLE;

REVOKE ALL ON DATABASE :"db" FROM PUBLIC;
REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT CONNECT ON DATABASE :"db" TO :"identity_user", :"platform_user";

CREATE SCHEMA identity AUTHORIZATION :"identity_user";
CREATE SCHEMA platform AUTHORIZATION :"platform_user";

ALTER ROLE :"identity_user" IN DATABASE :"db" SET search_path = identity;
ALTER ROLE :"platform_user" IN DATABASE :"db" SET search_path = platform;
ALTER ROLE :"identity_user" SET statement_timeout = '30s';
ALTER ROLE :"platform_user" SET statement_timeout = '30s';
SQL
