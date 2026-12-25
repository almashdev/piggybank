# shellcheck shell=bash
# pb migrate <slug> <dir> and pb db drift <slug> <dir> (spec section 4). Sourced by bin/pb.
#
# <dir> is a repository's db/ folder (with migrations/ and optionally extensions.txt) or the migrations folder
# itself. Files: NNNN_lower_snake.sql, applied in number order, each in one transaction as <code>_migrator after
# `set role <code>_owner`, recorded in app.schema_migrations with its SHA-256. An applied file whose hash differs
# from the repository's, an applied file missing from the repository, or a pending file numbered below an applied
# one stops the run before anything is changed.

MIG_NAME_RE='^([0-9]{4})_([a-z0-9]+(_[a-z0-9]+)*)\.sql$'

mig_dirs() { # dir -> sets MIG_DIR and EXT_FILE
  local d="${1%/}"
  [ -d "$d" ] || die "no such folder: $d"
  if [ -d "$d/migrations" ]; then MIG_DIR="$d/migrations"; EXT_FILE="$d/extensions.txt"
  else MIG_DIR="$d"; EXT_FILE="$(dirname "$d")/extensions.txt"; fi
}

# sql_top_level <file>: the SQL with comments, quoted strings and dollar-quoted function bodies taken out, so a scan sees
# only what runs as its own statement (a plpgsql body's nested `end;` is not transaction control)
sql_top_level() {
  # shellcheck disable=SC2016 # Perl's own variables
  perl -0777 -pe 's{--[^\n]*|/\*.*?\*/|[eE]\x27(?:[^\x27\\]|\\.|\x27\x27)*\x27|\x27(?:[^\x27]|\x27\x27)*\x27|(\$(?:[A-Za-z_]\w*)?\$).*?\1}{ }gs' "$1"
}

# mig_scan: checks every file name and body; fills MIG_FILES (sorted) and MIG_SHA[number]
mig_scan() {
  local f base n top bad=()
  declare -gA MIG_SHA=() MIG_BASE=()
  MIG_FILES=()
  while IFS= read -r f; do
    base=$(basename "$f")
    if ! [[ "$base" =~ $MIG_NAME_RE ]]; then bad+=("$base: name is not NNNN_lower_snake.sql"); continue; fi
    n=$((10#${BASH_REMATCH[1]}))
    [ -n "${MIG_BASE[$n]:-}" ] && { bad+=("$base: number ${BASH_REMATCH[1]} is also used by ${MIG_BASE[$n]}"); continue; }
    MIG_BASE[$n]="$base"
    MIG_SHA[$n]=$(sha256sum "$f" | cut -d' ' -f1)
    MIG_FILES+=("$f")
    # one transaction per file is the runner's: no transaction control, no psql commands, no extensions
    top=$(sql_top_level "$f")   # never piped into grep -q: under pipefail a match that ends grep early would read as no match
    if grep -qiE '(^|;)[[:space:]]*(begin|commit|rollback|end|start[[:space:]]+transaction|abort)[[:space:]]*(transaction|work)?[[:space:]]*;' <<<"$top"; then
      bad+=("$base: holds transaction control (each file already runs in one transaction)")
    fi
    if grep -qE '^[[:space:]]*\\' <<<"$top"; then bad+=("$base: holds a psql command (a line starting with a backslash)"); fi
    if grep -qiE '(create|drop|alter)[[:space:]]+extension' <<<"$top"; then
      bad+=("$base: creates or changes an extension (ask for it in db/extensions.txt instead)")
    fi
  done < <(find "$MIG_DIR" -maxdepth 1 -type f \( -name '*.sql' -o -name '*.SQL' \) | sort)
  if [ "${#bad[@]}" -gt 0 ]; then printf '[pb] migration refused: %s\n' "${bad[@]}" >&2; exit 1; fi
}

# mig_applied <slug>: "number|name|sha256" lines from the live table
# (none before the first migration: 0001 makes the table, and the owner of the schemas is the only one who can)
mig_applied() {
  local code; code=$(reg_get "$1" code)
  [ "$(pg_super "$(reg_get "$1" db)" -At -c "select to_regclass('app.schema_migrations') is not null")" = t ] || return 0
  printf 'set role %s_owner;\nselect number, name, sha256 from app.schema_migrations order by number;\n' "$code" |
    pg_as "$1" migrator psql -At -F'|'
}

# ext_sql: the statements that make what db/extensions.txt asks for, when the allow-list has it (nothing when it asks nothing)
ext_sql() {
  local name
  [ -f "$EXT_FILE" ] || return 0
  echo "set client_min_messages = warning;"
  while IFS= read -r name || [ -n "$name" ]; do
    name="${name%%#*}"; name="${name//[[:space:]]/}"
    [ -n "$name" ] || continue
    grep -qxF "$name" <(grep -vE '^[[:space:]]*(#|$)' "$SHARE/pg/extensions-allowed.txt") ||
      die "extension '$name' (in $EXT_FILE) is not on infra/pg/extensions-allowed.txt"
    printf 'create extension if not exists "%s" schema public;\n' "$name"
  done < "$EXT_FILE"
}

cmd_migrate() {
  local s="${1:-}" dir="${2:-}" code n f base num name sha maxa=0 pending=() actor t0 ext
  reg_check "$s"; [ -n "$dir" ] || die "usage: pb migrate <slug> <dir>"
  code=$(reg_get "$s" code)
  mig_dirs "$dir"; mig_scan
  install -d -m 700 "$STATE"
  exec 8> "$STATE/migrate-$s.lock"
  flock -w 120 8 || die "another migration of $s is running"

  declare -A applied=()
  while IFS='|' read -r num name sha; do
    [ -n "$num" ] || continue
    applied[$num]=1
    [ "$num" -gt "$maxa" ] && maxa=$num
    base="${MIG_BASE[$num]:-}"
    [ -n "$base" ] || die "applied migration $(printf %04d "$num")_$name is missing from $MIG_DIR (history is fixed: never remove a file)"
    [ "$base" = "$(printf %04d "$num")_$name.sql" ] || die "applied migration $(printf %04d "$num")_$name was renamed to $base"
    [ "${MIG_SHA[$num]}" = "$sha" ] || die "$base was edited after it was applied (database $sha, file ${MIG_SHA[$num]}); write a new migration instead"
  done < <(mig_applied "$s")

  ext=$(ext_sql) || exit 1
  [ -z "$ext" ] || pg_super "$(reg_get "$s" db)" <<<"$ext" > /dev/null
  for f in "${MIG_FILES[@]}"; do
    base=$(basename "$f"); n=$((10#${base:0:4}))
    [ -n "${applied[$n]:-}" ] && continue
    [ "$n" -lt "$maxa" ] && die "$base is not applied but $(printf %04d "$maxa") already is: migrations apply in number order (renumber it above $(printf %04d "$maxa"))"
    pending+=("$f")
  done
  if [ "${#pending[@]}" = 0 ]; then say "$s: up to date at $(printf %04d "$maxa")"; echo "$maxa"; return 0; fi

  actor="${PB_ACTOR:-$(id -un)}"; actor=$(echo "$actor" | tr -cd 'A-Za-z0-9._@:/-' | cut -c1-80)
  for f in "${pending[@]}"; do
    base=$(basename "$f"); n=$((10#${base:0:4})); name="${base:5}"; name="${name%.sql}"
    t0=$(date +%s)
    if ! {
      printf 'set client_min_messages = warning;\nbegin;\nset role %s_owner;\n' "$code"
      cat "$f"
      printf '\n;\nset role %s_owner;\n' "$code"
      printf "insert into app.schema_migrations (number, name, sha256, applied_by) values (%d, '%s', '%s', session_user || ' via %s');\n" \
        "$n" "$name" "${MIG_SHA[$n]}" "$actor"
      printf 'commit;\n'
    } | pg_as "$s" migrator psql > /dev/null 2> >(mask_sql_errors >&2); then
      job_run migrate "$s" failed "{\"number\":$n}"
      die "$base failed; it was rolled back and nothing after it ran"
    fi
    say "$s: applied $base ($(( $(date +%s) - t0 ))s)"
    maxa=$n
  done
  job_run migrate "$s" ok "{\"number\":$maxa,\"applied\":${#pending[@]}}"
  echo "$maxa"
}

# ---------------------------------------------------------------- drift check
# Strips what differs between two dumps of the same shape: comments, SET lines, psql restrict keys, blank lines.
drift_normalise() { grep -vE '^(--|SET |SELECT pg_catalog\.set_config|\\(un)?restrict |[[:space:]]*$)'; }
DRIFT_EXCLUDE=(-N extensions)

# cmd_db_drift <slug> <dir>: the live schema against a scratch database built from the applied migrations
cmd_db_drift() {
  local s="${1:-}" dir="${2:-}" db code w ext num name sha f
  reg_check "$s"; [ -n "$dir" ] || die "usage: pb db drift <slug> <dir>"
  db=$(reg_get "$s" db); code=$(reg_get "$s" code)
  mig_dirs "$dir"; mig_scan
  work_dir drift; w="$WORK_DIR"
  # as the superuser: a table made by hand may not be readable by any business role
  pg_super_tool pg_dump "$db" --schema-only "${DRIFT_EXCLUDE[@]}" > "$w/live.raw"
  scratch_start "drift-$s"
  { db_role_sets "$s" random; db_render "$s"; } | scratch_psql postgres > /dev/null
  ext=$(ext_sql) || exit 1
  [ -z "$ext" ] || scratch_psql "$db" <<<"$ext" > /dev/null
  while IFS='|' read -r num name sha; do
    [ -n "$num" ] || continue
    f="$MIG_DIR/${MIG_BASE[$num]}"
    { printf 'begin;\nset role %s_owner;\n' "$code"; cat "$f"; printf '\n;\ncommit;\n'; } | scratch_psql "$db" > /dev/null ||
      die "drift: ${MIG_BASE[$num]} does not apply to an empty database"
  done < <(mig_applied "$s")
  scratch_tool pg_dump --schema-only "${DRIFT_EXCLUDE[@]}" -d "$db" > "$w/expected.raw"
  for f in live expected; do drift_normalise < "$w/$f.raw" > "$w/$f.sql"; done
  # A database that came back from a dump prints some checks with fewer brackets than the one that made the dump. So when the
  # two differ, both are loaded and dumped once more, and only what still differs is drift.
  if ! diff -q "$w/expected.sql" "$w/live.sql" > /dev/null; then
    for f in live expected; do
      scratch_psql postgres -c "create database again_$f template template0"
      scratch_psql "again_$f" -c 'create schema if not exists extensions'
      if scratch_psql "again_$f" < "$w/$f.raw" > /dev/null 2> "$w/$f.err"; then
        scratch_tool pg_dump --schema-only "${DRIFT_EXCLUDE[@]}" -d "again_$f" | drift_normalise > "$w/$f.sql"
      else
        say "drift: the $f copy does not load a second time ($(head -n 1 "$w/$f.err")); compared as printed"
      fi
    done
  fi
  if diff -u "$w/expected.sql" "$w/live.sql" > "$w/diff"; then
    say "drift: none ($s matches its migrations)"; scratch_stop; return 0
  fi
  local objs
  objs=$(grep -E '^[-+](CREATE|ALTER|GRANT|REVOKE|COMMENT)' "$w/diff" | sed -E 's/^([-+])/\1 /' | cut -c1-160 | head -n 20 || true)
  [ -n "$objs" ] || objs=$(grep -E '^[-+][^-+]' "$w/diff" | cut -c1-200 | head -n 20 || true)
  echo "[pb] drift in $db (- expected from migrations, + live):" >&2
  echo "$objs" >&2
  job_run drift "$s" failed '{}'
  scratch_stop
  return 1
}
