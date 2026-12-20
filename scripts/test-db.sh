#!/usr/bin/env bash
# One command: a fresh database, every migration, every SQL test.
#   PB_PGURL=postgresql://postgres@127.0.0.1:55409/postgres scripts/test-db.sh        (a superuser on a server you run)
# PB_DB names the database (default pb_test); PB_KEEP=1 skips nothing but prints the URL to reuse for the app.
# Roles are made the way the hosted stack has them: anon, authenticated and service_role exist, the migrations run as
# the owner role, and the app connects as pb_server (a member of service_role, nothing else).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
ADMIN="${PB_PGURL:-postgresql://postgres@127.0.0.1:55409/postgres}"
DB="${PB_DB:-pb_test}"
DB_URL="${ADMIN%/*}/$DB"
# psql's own error lines can carry table values (DETAIL, literal): the CI log shows them hidden (infra/mask-sql-errors.sed).
run() { psql -X -q -v ON_ERROR_STOP=1 "$@" 2> >(sed -E -f "$ROOT/infra/mask-sql-errors.sed" >&2); }

run "$ADMIN" <<SQL
drop database if exists $DB;
do \$\$ declare r text; begin
  foreach r in array array['anon', 'authenticated', 'service_role', 'pb_owner'] loop
    if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I nologin', r); end if;
  end loop;
  if not exists (select 1 from pg_roles where rolname = 'pb_server') then create role pb_server login in role service_role; end if;
end \$\$;
create database $DB owner pb_owner;
revoke all on database $DB from public;
grant connect on database $DB to pb_server;
SQL
run "$DB_URL" -c "alter database $DB set timezone to 'UTC'" -c "revoke create on schema public from public" -c "grant usage, create on schema public to pb_owner"
while read -r ext; do [ -n "$ext" ] && run "$DB_URL" -c "create extension if not exists \"$ext\" schema public"; done < "$ROOT/db/extensions.txt"

echo "== migrations (each one transaction, as the owner role)"
for f in "$ROOT"/db/migrations/[0-9][0-9][0-9][0-9]_*.sql; do
  b="$(basename "$f")"; n="${b%%_*}"; sha="$(sha256sum "$f" | cut -d' ' -f1)"
  run "$DB_URL" -1 -c "set role pb_owner" -f "$f" \
      -c "insert into app.schema_migrations (number, name, sha256, applied_by) values ($((10#$n)), '${b%.sql}', '$sha', 'test-db')" >/dev/null
  echo "   $b"
done
[ -n "${PB_SKIP_TESTS:-}" ] && { echo "$DB_URL"; exit 0; }

echo "== tests"
run "$DB_URL" -f "$ROOT/db/tests/helpers.sql" >/dev/null
for f in "$ROOT"/db/tests/[0-9]*.sql; do echo "   $(basename "$f")"; run "$DB_URL" -f "$f" >/dev/null; done
echo "== summary"
psql -X -q -At "$DB_URL" -f "$ROOT/db/tests/summary.sql"
FAILED="$(psql -X -q -At "$DB_URL" -c "select count(*) from test.results where not passed")"
[ "$FAILED" = "0" ] || { echo "FAILED: $FAILED assertion(s)"; exit 1; }
echo "ALL DB TESTS PASSED"
