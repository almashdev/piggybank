#!/usr/bin/env bash
# The server's real commands, end to end, in Docker (REQ-077): pb up, db create, migrate, drift, deploy, rollback, the first
# account, staging beside production, backup and restore with and without a bucket, wal-g, health. CI runs it (job `server`).
#   sudo -E infra/tests/server.test.sh
# Needs Docker with compose, age, jq, zstd, perl, openssl. It uses the real container names, so it refuses a machine that runs
# them. PB_TEST_KEEP=1 leaves everything standing to look at. The app is a small stand-in; PB_TEST_BUILD=1 uses this repository's own `next build` instead.
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
[ ! -e /opt/pb ] || { echo "refused: this machine has /opt/pb" >&2; exit 2; }
for c in postgres caddy; do docker inspect "$c" > /dev/null 2>&1 && { echo "refused: a container named $c exists" >&2; exit 2; }; done
W=$(mktemp -d "${PB_TEST_TMP:-/tmp}/pb-server.XXXXXX"); chmod 755 "$W"
export PB_HOME="$W/opt" PB_SIZE_GB="${PB_SIZE_GB:-4}" TMPDIR="$W/tmp"
mkdir -p "$TMPDIR"
A="$PB_HOME"; PB="$A/bin/pb"
cleanup() {
  docker rm -f -v pb-test-s3 pb-pitr-test > /dev/null 2>&1 || true
  for s in piggybank staging; do docker rm -f -v "$s-web-blue" "$s-web-green" > /dev/null 2>&1 || true; docker volume rm "$s-files" > /dev/null 2>&1 || true; done
  docker rm -f -v postgres caddy > /dev/null 2>&1 || true
  docker volume rm pb-edge_caddy-config > /dev/null 2>&1 || true
  docker network rm net-piggybank net-staging > /dev/null 2>&1 || true
  docker images 'pb/*' -q | sort -u | xargs -r docker rmi -f > /dev/null 2>&1 || true
  rm -rf "$W"
}
[ -n "${PB_TEST_KEEP:-}" ] || trap cleanup EXIT
n=0
ok() { n=$((n + 1)); echo "ok $n - $*"; }
fail() { echo "FAIL: $*" >&2; exit 1; }
# refuses <why> <command...>: the command must fail and say so
refuses() { local why="$1" out; shift; if out=$("$@" 2>&1); then fail "should be refused ($why): $*"; fi; grep -q "$why" <<<"$out" || fail "refused for another reason than '$why': $out"; ok "refused: $why"; }
sql() { docker exec -i -u postgres postgres psql -XAtq -v ON_ERROR_STOP=1 -h /var/run/postgresql -d "$1" -c "$2"; }

echo "== install (the part of bootstrap.sh that fills /opt/pb)"
mkdir -p "$A"/{bin,lib,share,compose/{pg,edge,biz},caddy/sites,images/piggybank,images/staging,data,run}
cp -a "$ROOT/infra/." "$A/share/"; cp "$ROOT"/infra/lib/*.sh "$A/lib/"; cp "$ROOT/infra/bin/pb" "$A/bin/pb"
cp "$ROOT"/infra/compose/pg/{docker-compose.yml,wal-archive.sh,.env} "$A/compose/pg/"; cp "$ROOT/infra/compose/edge/docker-compose.yml" "$A/compose/edge/"
cp "$ROOT/infra/caddy/Caddyfile" "$A/caddy/"
chmod 755 "$A/compose/pg/wal-archive.sh"
echo "PG_PORT='${PB_TEST_PG_PORT:-55432}'" >> "$A/compose/pg/.env"
printf "CF_RANGES='173.245.48.0/20 2400:cb00::/32'\nHTTP_PORT='18080'\nHTTPS_PORT='18443'\n" > "$A/compose/edge/.env"

echo "== database"
"$PB" up pg
[ "$(sql postgres 'show server_version_num')" -ge 170000 ] || fail "not Postgres 17"
"$PB" db create piggybank; "$PB" db create piggybank; ok "pb db create, twice"
"$PB" backup run piggybank; ok "a backup of a database with no migration yet is no error"
"$PB" migrate piggybank "$ROOT/db"
want=$(find "$ROOT/db/migrations" -name '[0-9]*.sql' | wc -l)
[ "$(sql piggybank 'select count(*) from app.schema_migrations')" = "$want" ] || fail "not every migration is applied"
"$PB" migrate piggybank "$ROOT/db" 2>&1 | grep -q 'up to date' || fail "a second migrate is not a no-op"; ok "pb migrate: $want migrations, then up to date"
"$PB" db drift piggybank "$ROOT/db" 2>&1 | grep -q 'drift: none' || fail "drift on a fresh database"; ok "pb db drift: none"
sql piggybank 'create table pb.by_hand (id int)'; refuses 'drift in piggybank' "$PB" db drift piggybank "$ROOT/db"; sql piggybank 'drop table pb.by_hand'
mkdir -p "$W/badsql"
printf 'create function app.x() returns int language plpgsql as $f$\nbegin\n  begin\n    null;\n  end;\n  return 1; -- commit;\nend $f$;\nselect %scommit;%s;\n' "'" "'" > "$W/badsql/0001_fine.sql"
bash -c ". $A/lib/common.sh; . $A/lib/migrate.sh; mig_dirs $W/badsql; mig_scan" || fail "a nested end; in a function body was read as transaction control"; ok "a function body's nested end; passes the scan"
printf 'select 1;\ncommit;\n' > "$W/badsql/0002_bad.sql"
refuses 'transaction control' bash -c ". $A/lib/common.sh; . $A/lib/migrate.sh; mig_dirs $W/badsql; mig_scan"

echo "== the second copy, and the grants a server really has"
"$PB" db create staging; "$PB" migrate staging "$ROOT/db"
{ cat "$ROOT/db/tests/helpers.sql" "$ROOT/db/tests/01_rls.sql" "$ROOT/db/tests/02_security.sql"; } | docker exec -i -u postgres postgres psql -XAtq -h /var/run/postgresql -d piggybank_staging > /dev/null
bad=$(sql piggybank_staging "select string_agg(name || ': ' || coalesce(detail, ''), E'\n') from test.results where not passed")
[ -z "$bad" ] || fail "grants differ from the pinned list: $bad"; ok "the pinned function list and table rules hold on a database made by pb"
sql piggybank_staging 'drop schema test cascade' 2> /dev/null
fns="select string_agg(p.oid::regprocedure::text, ' ' order by p.oid::regprocedure::text) from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'app' and has_function_privilege"
[ "$(sql piggybank "$fns('pb_server', p.oid, 'execute')")" = "$(sql piggybank_staging "$fns('pbs_server', p.oid, 'execute')")" ] || fail "the two server roles can call different functions"
ok "both server roles call the same functions"
url() { sed -n "s/^DATABASE_URL='\(.*\)'$/\1/p" "$A/env/$1.env"; }
in_net() { docker run --rm --network "net-$1" "$(sed -n "s/^PG_IMAGE='\(.*\)'/\1/p" "$A/compose/pg/.env")" psql -XAtq "$2" -c 'select app.db_schema()' 2>&1; }
[ "$(in_net piggybank "$(url piggybank)")" -gt 0 ] || fail "the app's own connection string does not work"
in_net staging "$(url staging | sed 's/piggybank_staging/piggybank/')" > "$W/x" 2>&1 && fail "staging can open the production database"
in_net staging "$(url piggybank)" > "$W/x" 2>&1 && fail "the staging network can sign in to production"; ok "staging cannot reach the production database"

echo "== deploy"
"$PB" up edge
"$PB" up piggybank --domain piggybank.localhost; "$PB" up staging --domain staging.localhost
"$PB" env piggybank > "$W/env.txt" && fail "pb env must fail while a needed setting is missing"
grep -q '^MISSING  TELEGRAM_BOT_TOKEN' "$W/env.txt" && grep -q '^set      PB_COOKIE_SECRET' "$W/env.txt" || fail "pb env: $(cat "$W/env.txt")"
grep -qF "$(sed -n "s/^PB_COOKIE_SECRET='\(.*\)'$/\1/p" "$A/env/piggybank.env")" "$W/env.txt" && fail "pb env prints a value"; ok "pb env names what is missing and prints no value"
[ "$(stat -c %a "$A/env/piggybank.env")" = 600 ] || fail "the env file is readable by others"
grep -q "^PB_STAGE='production'" "$A/env/piggybank.env" && grep -q "^PB_STAGE='staging'" "$A/env/staging.env" || fail "PB_STAGE"
SECRET1=$(grep '^PB_KEY_ENC=' "$A/env/piggybank.env"); "$PB" up piggybank --domain piggybank.localhost
[ "$(grep '^PB_KEY_ENC=' "$A/env/piggybank.env")" = "$SECRET1" ] || fail "a second pb up changed a key"; ok "server keys are made once"

ctx="$W/ctx"; mkdir -p "$ctx/.next/static" "$ctx/.next/standalone" "$ctx/public" "$ctx/scripts" "$ctx/src/lib/auth"
cp "$ROOT/scripts/bootstrap-owner.mjs" "$ctx/scripts/"; cp "$ROOT/src/lib/auth/password.ts" "$ctx/src/lib/auth/"
if [ -n "${PB_TEST_BUILD:-}" ]; then rm -rf "$ctx/.next" "$ctx/public"; mkdir "$ctx/.next"; cp -a "$ROOT/.next/standalone" "$ROOT/.next/static" "$ctx/.next/"; cp -a "$ROOT/public" "$ctx/public"
else cat > "$ctx/.next/standalone/server.js" <<JS
const http = require('node:http'), v = process.env.APP_VERSION, s = $((10#$(basename "$(find "$ROOT/db/migrations" -name '[0-9]*.sql' | sort | tail -n 1)" | cut -c1-4)));
http.createServer((q, r) => {
  if (q.url === '/healthz') { r.statusCode = v.startsWith('bad') ? 500 : 200; return r.end('ok'); }
  r.setHeader('x-content-type-options', 'nosniff'); r.setHeader('content-security-policy', "default-src 'none'");
  if (process.env.PB_STAGE === 'staging') r.setHeader('x-robots-tag', 'noindex, nofollow');
  if (q.url === '/api/health') return r.end(JSON.stringify({ ok: true, version: v, schema: v.startsWith('ba5e') ? s - 1 : s, db_schema: s }));
  r.end('page');
}).listen(3000, '0.0.0.0');
process.on('SIGTERM', () => process.exit(0));
JS
fi
gate() { local s="$1"; shift; SSH_ORIGINAL_COMMAND="$*" bash "$A/share/bin/pb-ssh-gate" "$s"; }
send() { # <slug> <tag>: what infra/ci/deploy-app.sh does, without SSH
  local b="$W/bundle"; rm -rf "$b"; mkdir -p "$b/db"; cp -r "$ROOT/db/migrations" "$ROOT/db/extensions.txt" "$b/db/"; cp "$ROOT/infra/site.caddy" "$ROOT/infra/pages.txt" "$b/"
  docker build -q -f "$ROOT/infra/Dockerfile" --build-arg VERSION="$2" -t "pb/$1-web:$2" "$ctx" > /dev/null
  tar -C "$b" -cf - . | gate "$1" "upload $1-$2.bundle.tar"
  docker save "pb/$1-web:$2" | zstd -q | gate "$1" "upload $1-$2.tar.zst"
  docker rmi "pb/$1-web:$2" > /dev/null 2>&1 || true
}
send piggybank aaaaaaa1; gate piggybank "deploy piggybank piggybank-aaaaaaa1.tar.zst"; ok "first deploy through the gate"
site="$A/caddy/sites/piggybank.caddy"
grep -q '^www\.piggybank\.localhost {' "$site" && ! grep -q 'noindex\|__' "$site" || fail "the production site file: $(cat "$site")"
sleep 2; curl -ksS -m 20 --resolve piggybank.localhost:18443:127.0.0.1 https://piggybank.localhost:18443/api/health | jq -e '.ok and .version == "aaaaaaa1"' > /dev/null || fail "the site does not answer through Caddy"; ok "the site answers through Caddy"
web() { docker exec "piggybank-web-$(cat "$A/state/web-piggybank.color")" "$@"; }
web sh -c 'mkdir -p /data/files/evidence && echo one > /data/files/evidence/a.txt'
web sh -c 'touch /app/x' 2> /dev/null && fail "the app can write to its own code"
web sh -c 'touch /etc/x' 2> /dev/null && fail "the root file system is not read only"
for c in "piggybank-web-$(cat "$A/state/web-piggybank.color")" postgres caddy; do
  docker inspect -f '{{.HostConfig.ReadonlyRootfs}} {{.HostConfig.CapDrop}} {{.HostConfig.SecurityOpt}} {{.State.Health.Status}}' "$c" | grep -q '^true \[ALL\] \[no-new-privileges:true\] healthy$' || fail "$c is not hardened: $(docker inspect -f '{{json .HostConfig}}' "$c")"
done; ok "every container: read-only files, no capabilities it does not need, no new privileges, healthy"
send piggybank aaaaaaa2; gate piggybank "deploy piggybank piggybank-aaaaaaa2.tar.zst"
[ "$(web cat /data/files/evidence/a.txt)" = one ] || fail "a deploy lost an uploaded file"; ok "an uploaded file outlives a deploy"
if [ -z "${PB_TEST_BUILD:-}" ]; then
  send piggybank bad0bad0; refuses 'did not become healthy' gate piggybank "deploy piggybank piggybank-bad0bad0.tar.zst"
  send piggybank ba5eba5e; refuses 'rolling back to aaaaaaa2' gate piggybank "deploy piggybank piggybank-ba5eba5e.tar.zst"
fi
[ "$(docker inspect -f '{{.Config.Image}}' "piggybank-web-$(cat "$A/state/web-piggybank.color")")" = pb/piggybank-web:aaaaaaa2 ] || fail "a failed deploy did not leave the last good version serving"; ok "a bad version never replaces a good one"
if [ -n "${PB_TEST_BUILD:-}" ]; then gate piggybank "rollback piggybank"; ok "rollback"; fi
refuses 'refused' gate piggybank "deploy staging staging-aaaaaaa1.tar.zst"
refuses 'refused' gate piggybank "bootstrap x"
refuses 'characters' gate piggybank 'health; id'
send staging aaaaaaa1; gate staging "deploy staging staging-aaaaaaa1.tar.zst"
grep -q 'X-Robots-Tag "noindex, nofollow"' "$A/caddy/sites/staging.caddy" && ! grep -q '^www' "$A/caddy/sites/staging.caddy" || fail "the staging site file"
ok "staging runs beside production, closed to search engines"

echo "== the first account"
out=$("$PB" admin create piggybank owner@example.test "Owner O'Test" 2>/dev/null); grep -qE 'First password \(shown once\): [A-Za-z0-9-]{19}$' <<<"$out" || fail "no first password: $out"
[ "$(sql piggybank "select role || ' ' || name || ' ' || left(password_hash, 7) from pb.staff")" = "super_admin Owner O'Test scrypt\$" ] || fail "the account is wrong: $(sql piggybank 'select role, name from pb.staff')"
refuses 'already exist' "$PB" admin create piggybank two@example.test Two; ok "pb admin create makes one super admin"

echo "== backup and restore, no bucket"
"$PB" backup run; "$PB" backup files
stamp=$(find "$A/backup/local/piggybank" -mindepth 1 -maxdepth 1 -printf '%f\n' | sort | tail -n 1); fstamp=$(basename "$(find "$A/backup/local/piggybank-files" -name '*.tar.gz' | sort | tail -n 1)" .tar.gz)
sql piggybank "update pb.staff set name = 'Changed after the dump'"; web sh -c 'rm /data/files/evidence/a.txt'
refuses 'add --yes' "$PB" backup restore piggybank "$stamp" --local
"$PB" backup restore piggybank "$stamp" --local --yes; "$PB" backup restore-files piggybank --local "$fstamp" --yes
[ "$(sql piggybank 'select name from pb.staff')" = "Owner O'Test" ] || fail "the restored database is not the dump"
[ "$(web cat /data/files/evidence/a.txt)" = one ] || fail "the restored file is missing or not readable by the app"
[ "$(sql piggybank "$fns('pb_server', p.oid, 'execute')")" = "$(sql piggybank_staging "$fns('pbs_server', p.oid, 'execute')")" ] || fail "a restore changed the grants"
out=$("$PB" db drift piggybank "$ROOT/db" 2>&1) || fail "drift after a restore: $out"; ok "database and files come back, with the same grants"

echo "== backup and restore, with a bucket"
v=$(sed -n 's/^WALG_VERSION=//p' "$ROOT/infra/bootstrap.sh"); sum=$(sed -n 's/^WALG_SHA256=\([0-9a-f]*\).*/\1/p' "$ROOT/infra/bootstrap.sh")
curl -fsSL -o "$W/walg.tgz" "https://github.com/wal-g/wal-g/releases/download/$v/wal-g-pg-ubuntu-24.04-amd64.tar.gz"
echo "$sum  $W/walg.tgz" | sha256sum -c - > /dev/null; tar -C "$W" -xzf "$W/walg.tgz"; install -m 755 "$W/wal-g-pg-ubuntu-24.04-amd64" "$A/bin/wal-g"
gw=$(docker network inspect bridge -f '{{(index .IPAM.Config 0).Gateway}}'); mkdir -p "$W/s3/pb-test" "$W/s3/pb-test-two"
# 0s: this test also writes straight to the disk of the bucket, and a listing less than a second old would hide such a file
docker run -d --name pb-test-s3 -p "$gw:19199:9199" -v "$W/s3:/s3" rclone/rclone:1.68.2 serve s3 --dir-cache-time 0s --addr :9199 --auth-key testkey123,testsecret123 /s3 > /dev/null; sleep 2
export PB_TEST_HTTP_BUCKET='s?'
S3="http://$gw:19199"
# plain http is allowed only with this variable set (the test's bucket is on this machine)
printf '{"endpoint":"%s","region":"us-east-1","bucket":"pb-test","access_key_id":"testkey123","secret_access_key":"testsecret123"}' "$S3" | "$PB" backup configure > "$W/keys.txt"
grep '^AGE-SECRET-KEY-' "$W/keys.txt" > "$W/identity" || fail "no age key printed"; grep -q '^[0-9a-f]\{64\}$' "$W/keys.txt" || fail "no wal-g key printed"
[ -n "$(ls "$W/s3/pb-test/walg/basebackups_005" 2>/dev/null)" ] || fail "no base backup in the bucket"; ok "pb backup configure makes the keys and the first base backup"
for d in 2020-01-02T0000Z 2020-01-05T0000Z; do mkdir -p "$W/s3/pb-test/dumps/piggybank/$d"; echo x > "$W/s3/pb-test/dumps/piggybank/$d/dump.age"; done
"$PB" backup run
kept=$(ls "$W/s3/pb-test/dumps/piggybank"); [ "$(wc -l <<<"$kept")" = 1 ] || fail "old offsite copies are not pruned: $kept"; ok "old offsite copies are pruned with one app"
grep -rlqa 'owner@example.test' "$W/s3/pb-test/dumps" "$W/s3/pb-test/config" && fail "the bucket holds a readable dump"
[ -n "$(ls "$W/s3/pb-test/config/")" ] || fail "no config backup"; ok "dump and config are in the bucket, encrypted"
# a readable copy from before the encryption goes once the encrypted one is checked
mkdir -p "$W/s3/pb-test/files/piggybank/current/evidence" && echo one > "$W/s3/pb-test/files/piggybank/current/evidence/a.txt"
"$PB" backup files; web sh -c 'echo two > /data/files/evidence/a.txt'; "$PB" backup files
[ -z "$(find "$W/s3/pb-test/files" -type f 2>/dev/null)" ] && [ -n "$(find "$W/s3/pb-test/files-enc/piggybank/current" -type f)" ] && ! find "$W/s3/pb-test/files-enc" -name '*a.txt*' | grep -q . && ! grep -rqx 'two' "$W/s3/pb-test/files-enc" || fail "the uploaded files are readable in the bucket"; ok "uploaded files are in the bucket, encrypted, names too"
sql piggybank "update pb.staff set name = 'Changed again'"; web sh -c 'rm -r /data/files/evidence'
"$PB" backup restore piggybank "$kept" --identity "$W/identity" --yes; "$PB" backup restore-files piggybank --yes
[ "$(sql piggybank 'select name from pb.staff')" = "Owner O'Test" ] && [ "$(web cat /data/files/evidence/a.txt)" = two ] || fail "the restore from the bucket"
"$PB" backup restore-files piggybank --day "$(date -u +%F)" --yes; [ "$(web cat /data/files/evidence/a.txt)" = one ] || fail "an older version of a file does not come back"; ok "database, files and an older file version come back from the bucket"
# the first encrypted night broke off half way: the whole readable copy is still there, and a restore misses nothing
mkdir -p "$W/s3/pb-test/files/piggybank/current/evidence"; echo one > "$W/s3/pb-test/files/piggybank/current/evidence/a.txt"; echo three > "$W/s3/pb-test/files/piggybank/current/evidence/b.txt"; web sh -c 'rm -r /data/files/evidence'
sleep 2   # written past the test's bucket, which remembers a folder for a second (--dir-cache-time)
"$PB" backup restore-files piggybank --yes; [ "$(web cat /data/files/evidence/a.txt)$(web cat /data/files/evidence/b.txt)" = twothree ] || fail "a half encrypted copy hides files"; rm -r "$W/s3/pb-test/files"; web rm /data/files/evidence/b.txt; ok "a half encrypted copy never wins over the whole older one"
# a bucket that does not answer is a failure with a reason, never "no files"
docker stop pb-test-s3 > /dev/null
said=$("$PB" backup restore-files piggybank --yes 2>&1) && fail "a restore from a bucket that does not answer says it worked"
grep -q 'could not be read, so nothing was put back' <<<"$said" || fail "no reason when the bucket does not answer: $said"
docker start pb-test-s3 > /dev/null; sleep 2; ok "a bucket that cannot be read stops the restore and says so"
BACKUP_AGE_IDENTITY="$(cat "$W/identity")" BACKUP_WALG_KEY="$(grep -m1 '^[0-9a-f]\{64\}$' "$W/keys.txt")" BACKUP_S3_ENDPOINT="$S3" BACKUP_S3_REGION=us-east-1 BACKUP_S3_BUCKET=pb-test BACKUP_S3_ACCESS_KEY_ID=testkey123 BACKUP_S3_SECRET_ACCESS_KEY=testsecret123 \
  bash "$ROOT/infra/backup/offsite-restore-test.sh"; ok "the offsite restore test passes without the server"
"$PB" backup pitr-test | tee "$W/pitr.txt"; jq -se 'map(select(.db == "piggybank"))[0].rows > 0' "$W/pitr.txt" > /dev/null || fail "point in time: no rows"; ok "base backup plus WAL replays to the end"
"$PB" backup report > /dev/null; ok "pb backup report"
second() { printf '{"endpoint":"%s","region":"us-east-1","bucket":"%s","access_key_id":"%s","secret_access_key":"testsecret123"}' "$S3" "$1" "$2"; }
second pb-test testkey123 > "$W/same.json"; second pb-test-two wrongkey > "$W/wrong.json"
refuses 'this is the first bucket' "$PB" backup configure-second < "$W/same.json"
second pb-test-two testkey123 | "$PB" backup configure-second
refuses 'did not answer' "$PB" backup configure-second < "$W/wrong.json"
two="$W/s3/pb-test-two"; [ -f "$two/dumps/piggybank/$kept/dump.age" ] && [ -n "$(ls "$two/config")" ] && [ -n "$(find "$two/files-enc/piggybank/current" -type f)" ] && [ ! -e "$two/files" ] || fail "the second bucket has no full copy: $(find "$two" -type f | head)"
rm -r "$W/s3/pb-test/dumps/piggybank"; "$PB" backup second
[ -f "$two/dumps/piggybank/$kept/dump.age" ] || fail "a dump that is gone from the first bucket left the second one too"
BACKUP_AGE_IDENTITY="$(cat "$W/identity")" BACKUP_WALG_KEY="$(grep -m1 '^[0-9a-f]\{64\}$' "$W/keys.txt")" BACKUP_S3_ENDPOINT="$S3" BACKUP_S3_REGION=us-east-1 BACKUP_S3_BUCKET=pb-test-two BACKUP_S3_ACCESS_KEY_ID=testkey123 BACKUP_S3_SECRET_ACCESS_KEY=testsecret123 \
  bash "$ROOT/infra/backup/offsite-restore-test.sh"; ok "the second copy is complete, outlives the first, and restores without the server"

echo "== daily jobs"
"$PB" health > "$W/health.txt" || true
grep '^FAULT' "$W/health.txt" | grep -v 'certificate\|disk' && fail "health: $(cat "$W/health.txt")"; grep -q '^ok    files piggybank' "$W/health.txt" || fail "health does not check the file backup"; ok "pb health: $(tail -n 1 "$W/health.txt")"
"$PB" report > "$W/report.txt"; grep -q ' calls, ' "$W/report.txt" || fail "pb report shows no query times"; "$PB" crawl; ok "pb report and pb crawl"
echo "ALL $n SERVER CHECKS PASSED"
