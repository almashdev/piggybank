# shellcheck shell=bash
# Shared functions of the `pb` helper (infra/bin/pb). Sourced, never run.
#
# Paths: PB_HOME (default /opt/pb) is the server layout of spec 2.1; PB_SHARE (default $PB_HOME/share)
# holds the installed copy of this repository's infra/ folder (templates, registry, SQL).
#
# Postgres runs in the `postgres` container: the superuser through the socket (peer), the login roles over TCP to
# 127.0.0.1 (pg_hba 3.3).

A="${PB_HOME:-/opt/pb}"
export PB_HOME="$A"   # the compose files mount from it
SHARE="${PB_SHARE:-$A/share}"
ENV_DIR="$A/env"
STATE="$A/state"
LOG_DIR="$A/log"
PG_CONTAINER="${PB_PG_CONTAINER:-postgres}"
PG_SUPERUSER=postgres

say() { echo "[pb] $*" >&2; }
# mask_sql_errors: stdin to stdout with the value part of a database error hidden (the deploy log is public: infra/mask-sql-errors.sed)
mask_sql_errors() { sed -E -f "$SHARE/mask-sql-errors.sed"; }
die() { echo "[pb] ERROR: $*" >&2; exit 1; }
need() { local c; for c in "$@"; do command -v "$c" > /dev/null || die "missing command: $c"; done; }
now_stamp() { date -u +%Y-%m-%dT%H%MZ; }

# ---------------------------------------------------------------- registry (businesses.conf)
REGISTRY="${PB_REGISTRY:-$SHARE/businesses.conf}"

reg_lines() { grep -vE '^[[:space:]]*(#|$)' "$REGISTRY"; }
reg_slugs() { reg_lines | awk '{print $1}'; }
# reg_get <slug> <field>: code db net conn
reg_get() {
  local col
  case "$2" in code) col=2 ;; db) col=3 ;; net) col=4 ;; conn) col=5 ;;
    *) die "reg_get: unknown field $2" ;; esac
  reg_lines | awk -v s="$1" -v c="$col" '$1 == s {print $c; found=1} END {exit !found}'
}
reg_check() {
  if [[ "${1:-}" =~ ^[a-z][a-z0-9]{1,20}$ ]] && reg_get "$1" code > /dev/null 2>&1; then return 0; fi
  die "unknown slug '${1:-}' (see businesses.conf)"
}
# reg_stage <slug>: production or staging (the slug `staging` is the closed test copy of the site)
reg_stage() { if [ "$1" = staging ]; then echo staging; else echo production; fi; }
reg_subnet() { echo "172.30.$(reg_get "$1" net).0/24"; }

# ---------------------------------------------------------------- env files (KEY='value', 0600 root)
env_file() { echo "$ENV_DIR/$1.env"; }
env_get() { # file key -> value (empty when absent)
  local line
  [ -f "$1" ] || return 0
  line=$(grep -m1 "^$2=" "$1" || true)
  line="${line#*=}"; line="${line#\'}"; line="${line%\'}"
  printf '%s' "$line"
}
env_set() { # file key value: replaces or appends, atomically, never echoes the value
  local f="$1" k="$2" v="$3" t
  [[ "$k" =~ ^[A-Z][A-Z0-9_]*$ ]] || die "env_set: bad name $k"
  case "$v" in *"'"* | *$'\n'*) die "env_set: $k holds a quote or newline" ;; esac
  install -d -m 700 "$(dirname "$f")"
  [ -f "$f" ] || { : > "$f"; chmod 600 "$f"; }
  t=$(mktemp "$f.XXXXXX"); chmod 600 "$t"
  grep -v "^$k=" "$f" > "$t" || true
  printf "%s='%s'\n" "$k" "$v" >> "$t"
  mv "$t" "$f"
}
rand_hex() { openssl rand -hex "${1:-32}"; }
# ensure_secret file key [bytes]: makes the value once, keeps it afterwards
ensure_secret() { [ -n "$(env_get "$1" "$2")" ] || env_set "$1" "$2" "$(rand_hex "${3:-32}")"; }

# ---------------------------------------------------------------- Postgres access
# pg_super <db> [psql args...]: psql as the cluster superuser (socket, peer); SQL on stdin
pg_super() {
  local db="$1"; shift
  docker exec -i -u postgres "$PG_CONTAINER" psql -X -q -v ON_ERROR_STOP=1 -h /var/run/postgresql -U "$PG_SUPERUSER" -d "$db" "$@"
}
# pg_super_tool <cmd> <db> [args]: pg_dump or pg_restore as the superuser through the socket
pg_super_tool() {
  local cmd="$1" db="$2"; shift 2
  docker exec -i -u postgres "$PG_CONTAINER" "$cmd" -h /var/run/postgresql -U "$PG_SUPERUSER" -d "$db" "$@"
}

# Every login role's password is kept in env/pg.env as <CODE>_<SUFFIX>_PASSWORD (root only; the postgres container
# is the only one that reads that file). The app's env file gets only its own connection string.
role_pw_key() { echo "$(reg_get "$1" code)_$2_PASSWORD" | tr '[:lower:]' '[:upper:]'; }
# role_password <slug> <suffix>: the stored password of <code>_<suffix>
role_password() { env_get "$(env_file pg)" "$(role_pw_key "$1" "$2")"; }
# pg_as <slug> <suffix> [cmd] [args...]: runs psql (or pg_dump, pg_restore) as <code>_<suffix> over TCP to
# 127.0.0.1 in the business's database; stdin passes through
pg_as() {
  local slug="$1" suffix="$2" cmd="${3:-psql}" code db pw
  shift 2; [ $# -gt 0 ] && shift
  code=$(reg_get "$slug" code); db=$(reg_get "$slug" db)
  pw=$(role_password "$slug" "$suffix")
  [ -n "$pw" ] || die "no password stored for ${code}_$suffix (run: pb db create $slug)"
  local extra=() flags=(-i)
  [ "$cmd" = psql ] && extra=(-X -q -v ON_ERROR_STOP=1)
  [ -t 0 ] && [ -t 1 ] && flags=(-it)
  [ -n "${PGOPTIONS:-}" ] && flags+=(-e PGOPTIONS)
  # the password goes in by name: its value is never on a command line
  PGPASSWORD="$pw" docker exec "${flags[@]}" -e PGPASSWORD "$PG_CONTAINER" "$cmd" "${extra[@]}" -h 127.0.0.1 -U "${code}_$suffix" -d "$db" "$@"
}
pg_image() { env_get "$SHARE/compose/pg/.env" PG_IMAGE; }

# ---------------------------------------------------------------- scratch Postgres (restore tests, drift check)
# scratch_start <name>: a throwaway server with no network, 1 GB, low priority. Sets SCRATCH_NAME.
# scratch_psql <db> [args], scratch_tool <cmd> [args] (stdin passes through), scratch_stop.
scratch_start() {
  SCRATCH_NAME="pb-scratch-$1"
  docker rm -f -v "$SCRATCH_NAME" > /dev/null 2>&1 || true
  SCRATCH_PW=$(rand_hex 16)
  # no network (loopback only), 1 GB, one CPU; the superuser's password is this run's random one
  docker run -d --name "$SCRATCH_NAME" --network none --memory 1g --cpus 1 --shm-size 256m \
    -e POSTGRES_PASSWORD="$SCRATCH_PW" "$(pg_image)" \
    postgres -c shared_buffers=128MB -c max_connections=20 -c fsync=off -c max_wal_size=2GB > /dev/null
  for _ in $(seq 1 90); do
    # the image's first start is a socket-only server: TCP answers only on the real one
    if [ "$(PGPASSWORD="$SCRATCH_PW" docker exec -e PGPASSWORD "$SCRATCH_NAME" psql -XAtq -h 127.0.0.1 -U "$PG_SUPERUSER" -d postgres -c 'select 1' 2>/dev/null)" = 1 ]; then return 0; fi
    sleep 1
  done
  docker logs --tail 30 "$SCRATCH_NAME" >&2; die "scratch Postgres did not start"
}
scratch_psql() {
  local db="$1"; shift
  PGPASSWORD="$SCRATCH_PW" docker exec -i -e PGPASSWORD "$SCRATCH_NAME" nice -n 10 psql -X -q -v ON_ERROR_STOP=1 -h 127.0.0.1 -U "$PG_SUPERUSER" -d "$db" "$@"
}
scratch_tool() {
  local cmd="$1"; shift
  PGPASSWORD="$SCRATCH_PW" docker exec -i -e PGPASSWORD "$SCRATCH_NAME" nice -n 10 "$cmd" -h 127.0.0.1 -U "$PG_SUPERUSER" "$@"
}
scratch_address() { echo "docker exec -it -e PGPASSWORD=$SCRATCH_PW $SCRATCH_NAME psql -h 127.0.0.1 -U $PG_SUPERUSER"; }
scratch_stop() {
  [ -n "${SCRATCH_NAME:-}" ] || return 0
  docker rm -f -v "$SCRATCH_NAME" > /dev/null 2>&1 || true
  SCRATCH_NAME=""
}

# work folders removed on exit, whatever the exit (bin/pb's trap)
CLEANUP_DIRS=()
# work_dir <name>: sets WORK_DIR (never call it in a $(...) subshell: the list below would be lost)
work_dir() { WORK_DIR=$(mktemp -d "${TMPDIR:-/tmp}/pb-$1.XXXXXX"); CLEANUP_DIRS+=("$WORK_DIR"); }
cleanup_all() {
  scratch_stop
  local d; for d in "${CLEANUP_DIRS[@]}"; do [ -n "$d" ] && rm -rf "$d"; done
  return 0
}

# ---------------------------------------------------------------- job results and alerts
# job_run <job> <slug> <ok|failed> <detail-json>: appends to log/jobs.jsonl (ids and counts only, no personal data).
job_run() {
  local line
  line=$(jq -nc --arg job "$1" --arg biz "$2" --arg status "$3" --argjson detail "${4:-{\}}" --arg at "$(date -u +%FT%TZ)" \
    '{job: $job, biz: $biz, status: $status, at: $at, detail: $detail}')
  install -d -m 750 "$LOG_DIR"
  echo "$line" >> "$LOG_DIR/jobs.jsonl"
}
# alert <key> <fault|clear> <message>: once per fault, again when cleared, at most every 30 minutes (spec 11).
# Goes to PiggyBank's own team: the bot to ALERT_TELEGRAM_CHAT (env/ops.env, with the bot token from env/piggybank.env),
# and ALERT_WEBHOOK_URL when set. Nothing leaves for another company's host.
alert() {
  local key="$1" kind="$2" msg="$3" f last now body hook
  install -d -m 700 "$STATE/alerts"
  f="$STATE/alerts/$(echo "$key" | tr -c 'a-zA-Z0-9_.-' '_')"
  now=$(date +%s)
  if [ "$kind" = fault ]; then
    last=$(cat "$f" 2>/dev/null || echo 0)
    [ $(( now - last )) -lt 1800 ] && return 0
    echo "$now" > "$f"
  else
    [ -f "$f" ] || return 0
    rm -f "$f"
  fi
  body=$(jq -nc --arg k "$key" --arg kind "$kind" --arg m "$msg" --arg host "$(hostname)" \
    '{key: $k, kind: $kind, message: $m, host: $host, severity: (if $kind == "fault" then "urgent" else "info" end)}')
  say "alert $kind: $msg"
  local chat tok
  chat=$(env_get "$(env_file ops)" ALERT_TELEGRAM_CHAT); tok=$(env_get "$(env_file piggybank)" TELEGRAM_BOT_TOKEN)
  [ -n "$chat" ] && [ -n "$tok" ] && curl -sS -m 10 -X POST -K <(printf 'url = "https://api.telegram.org/bot%s/sendMessage"\n' "$tok") --data-urlencode "chat_id=$chat" --data-urlencode "text=PiggyBank server $kind: $msg" > /dev/null 2>&1
  hook=$(env_get "$(env_file ops)" ALERT_WEBHOOK_URL)
  [ -n "$hook" ] && curl -sS -m 10 -X POST "$hook" -H 'content-type: application/json' --data "$body" > /dev/null 2>&1
  return 0
}
