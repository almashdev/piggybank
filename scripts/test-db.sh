#!/usr/bin/env bash
# One command: a fresh database, every migration, every SQL test.
#   PB_PGURL=postgresql://postgres@127.0.0.1:55409/postgres scripts/test-db.sh        (a superuser on a server you run)
# PB_DB names the database (default pb_test); PB_KEEP=1 skips nothing but prints the URL to reuse for the app.
# The database is made by the server's own template (infra/pg/create-db.sql.tmpl, what `pb db create` runs), so the grants
# tested here are the grants a server has. Roles are cluster wide: one that exists is left as it is, and the app connects
# as pb_server (a member of service_role, nothing else).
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
  if not exists (select 1 from pg_roles where rolname = 'pb_migrator') then create role pb_migrator login noinherit in role pb_owner; end if;
  if not exists (select 1 from pg_roles where rolname = 'pb_backup') then create role pb_backup login bypassrls; end if;
end \$\$;
SQL
# the template after its role part, with this run's database name
sed -e '1,/^-- @@roles-end/d' -e "s/{{DB}}/$DB/g" -e 's/{{CODE}}/pb/g' -e 's/{{CONN}}/100/g' "$ROOT/infra/pg/create-db.sql.tmpl" | run "$ADMIN" >/dev/null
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
WARN="$(mktemp)"; trap 'rm -f "$WARN"' EXIT
for f in "$ROOT"/db/tests/[0-9]*.sql; do echo "   $(basename "$f")"; run "$DB_URL" -f "$f" 2> >(tee -a "$WARN" >&2) >/dev/null; done
echo "== summary"
psql -X -q -At "$DB_URL" -f "$ROOT/db/tests/summary.sql"
FAILED="$(psql -X -q -At "$DB_URL" -c "select count(*) from test.results where not passed")"
[ "$FAILED" = "0" ] || { echo "FAILED: $FAILED assertion(s)"; exit 1; }
# a check inside a transaction that is rolled back leaves no row, only its warning
sleep 1; if grep -q 'WARNING:  FAIL  ' "$WARN"; then echo "FAILED: $(grep -c 'WARNING:  FAIL  ' "$WARN") assertion(s) in a rolled back part, see the warnings above"; exit 1; fi
echo "ALL DB TESTS PASSED"
