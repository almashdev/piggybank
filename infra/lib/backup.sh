# shellcheck shell=bash
# pb backup ... (spec section 5). Sourced by bin/pb. Step by step: docs/runbooks/restore.md.
#
# Offsite bucket (S3 API; start: Cloudflare R2 `pb-backups`), laid out as spec 5.1:
#   dumps/<slug>/<stamp>/dump.age, manifest.json   nightly per-database pg_dump -Fc, age-encrypted
#   walg/                                            wal-g base backups and WAL (libsodium-encrypted by wal-g)
#   files-enc/<slug>/current/, .../old/<day>/        uploaded files, the volume <slug>-files (rclone sync; contents and file names
#                                                    encrypted before they leave; replaced or deleted files kept 30 days)
#   files/<slug>/...                                 copies from before the encryption: removed once the encrypted copy is checked
# Without a bucket the newest three dumps and file copies stay on this server, in $A/backup/local.
#   config/<stamp>.tar.gz.age                        env/, caddy/, compose/ (14 kept)
# A second bucket at another company (`pb backup configure-second`) gets a copy of dumps/, config/ and files-enc/ every night after
# the file backup, with the same layout: an account that is closed or emptied by mistake never takes the only copy along.
# Settings: $A/backup/walg.env (bucket, keys, wal-g key; written by `pb backup configure`) and
# $A/backup/age-recipient.txt (the age public key; the private key never touches the server).

B="$A/backup"
WALG_ENV="$B/walg.env"
AGE_RECIPIENT="$B/age-recipient.txt"
SECOND_ENV="$B/second.env"
RCLONE_IMAGE="${PB_RCLONE_IMAGE:-rclone/rclone:1.68.2}"
WALG_RUN_IMAGE="${PB_WALG_RUN_IMAGE:-ubuntu:24.04}"
STAMP_RE='^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{4}Z$'

backup_configured() { [ -s "$WALG_ENV" ] && [ -s "$AGE_RECIPIENT" ]; }
second_configured() { [ -s "$SECOND_ENV" ]; }
second_bucket() { env_get "$SECOND_ENV" BUCKET; }
bucket_name() { local p; p=$(env_get "$WALG_ENV" WALG_S3_PREFIX); p="${p#s3://}"; echo "${p%%/*}"; }

# rcl <rclone args>: rclone in a throwaway container, the bucket as remote `r2:` and the second one as `s2:`; settings by environment only, their values
# never on a command line. RCL_VOLUME=<docker volume>:/files[:ro] adds the uploaded files. RCL_SEALED=1 adds the remote `r2e:`, the
# uploaded files in the bucket, encrypted here with a key made from the saved wal-g key (so there is no third key to keep).
rcl() (
  backup_configured || die "the backup bucket is not configured (pb backup configure)"
  local vols=(-v "$A:$A")
  [ -n "${RCL_VOLUME:-}" ] && vols+=(-v "$RCL_VOLUME")
  export RCLONE_CONFIG_R2_TYPE=s3 RCLONE_CONFIG_R2_PROVIDER=Other RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
  RCLONE_CONFIG_R2_ENDPOINT=$(env_get "$WALG_ENV" AWS_ENDPOINT); export RCLONE_CONFIG_R2_ENDPOINT
  RCLONE_CONFIG_R2_REGION=$(env_get "$WALG_ENV" AWS_REGION); export RCLONE_CONFIG_R2_REGION
  RCLONE_CONFIG_R2_ACCESS_KEY_ID=$(env_get "$WALG_ENV" AWS_ACCESS_KEY_ID); export RCLONE_CONFIG_R2_ACCESS_KEY_ID
  RCLONE_CONFIG_R2_SECRET_ACCESS_KEY=$(env_get "$WALG_ENV" AWS_SECRET_ACCESS_KEY); export RCLONE_CONFIG_R2_SECRET_ACCESS_KEY
  [[ "$RCLONE_CONFIG_R2_ENDPOINT" == *r2.cloudflarestorage.com* ]] && RCLONE_CONFIG_R2_PROVIDER=Cloudflare
  if second_configured; then
    local v
    export RCLONE_CONFIG_S2_TYPE=s3 RCLONE_CONFIG_S2_PROVIDER=Other RCLONE_CONFIG_S2_NO_CHECK_BUCKET=true
    for v in ENDPOINT REGION ACCESS_KEY_ID SECRET_ACCESS_KEY; do export "RCLONE_CONFIG_S2_$v=$(env_get "$SECOND_ENV" "$v")"; done
    [[ "$RCLONE_CONFIG_S2_ENDPOINT" == *r2.cloudflarestorage.com* ]] && RCLONE_CONFIG_S2_PROVIDER=Cloudflare
    for v in TYPE PROVIDER ENDPOINT REGION ACCESS_KEY_ID SECRET_ACCESS_KEY NO_CHECK_BUCKET; do vols+=(-e "RCLONE_CONFIG_S2_$v"); done
  fi
  if [ -n "${RCL_SEALED:-}" ]; then
    local k; k=$(env_get "$WALG_ENV" WALG_LIBSODIUM_KEY)
    [[ "$k" =~ ^[0-9a-f]{64}$ ]] || die "the saved backup key (walg_key) is needed for the uploaded files"
    export RCLONE_CONFIG_R2E_TYPE=crypt RCLONE_CONFIG_R2E_DIRECTORY_NAME_ENCRYPTION=false
    RCLONE_CONFIG_R2E_REMOTE="r2:$(bucket_name)/files-enc"; export RCLONE_CONFIG_R2E_REMOTE
    RCLONE_CONFIG_R2E_PASSWORD=$(printf 'pb-files:%s' "$k" | sha256sum | cut -d' ' -f1 | docker run --rm -i --network none "$RCLONE_IMAGE" obscure -)
    [ -n "$RCLONE_CONFIG_R2E_PASSWORD" ] || die "no key for the uploaded files"
    export RCLONE_CONFIG_R2E_PASSWORD
    for k in TYPE REMOTE PASSWORD DIRECTORY_NAME_ENCRYPTION; do vols+=(-e "RCLONE_CONFIG_R2E_$k"); done
  fi
  docker run --rm -i "${vols[@]}" -e RCLONE_CONFIG_R2_TYPE -e RCLONE_CONFIG_R2_PROVIDER -e RCLONE_CONFIG_R2_ENDPOINT \
    -e RCLONE_CONFIG_R2_REGION -e RCLONE_CONFIG_R2_ACCESS_KEY_ID -e RCLONE_CONFIG_R2_SECRET_ACCESS_KEY \
    -e RCLONE_CONFIG_R2_NO_CHECK_BUCKET "$RCLONE_IMAGE" "$@"
)
# rcl_has <remote:path>: is anything there? 0 yes, 1 nothing, 2 the bucket could not be read. Never take the last for "nothing":
# a restore would leave files out without a word. rclone ends with 3 when the folder is not there.
rcl_has() {
  local out rc=0
  out=$(rcl lsf "$1/" --low-level-retries 5 2>/dev/null < /dev/null) || rc=$?
  case "$rc" in 0|3) [ -n "$out" ] ;; *) return 2 ;; esac
}
# files_tool <slug> <ro|rw> <command...>: a command on the uploaded files (/files), as root, no network
files_tool() {
  local s="$1" mode="$2"; shift 2
  docker run --rm -i --network none --user 0 --entrypoint "$1" -v "$s-files:/files:$mode" -v "$B:$B" "$(pg_image)" "${@:2}"
}

# ---------------------------------------------------------------- retention (7 nights, 4 Sundays, 3 firsts)
# dump_keep <stamp YYYY-MM-DDTHHMMZ> <now epoch>: exit 0 to keep. A name that is not a stamp is never deleted.
dump_keep() {
  local stamp="$1" now="$2" day t age
  [[ "$stamp" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{4}Z$ ]] || return 0
  day="${stamp:0:10}"
  t=$(date -u -d "$day ${stamp:11:2}:${stamp:13:2}" +%s 2>/dev/null) || return 0
  age=$(( now - t ))
  [ "$age" -lt $(( 7 * 86400 )) ] && return 0
  [ "$(date -u -d "$day" +%u)" = 7 ] && [ "$age" -lt $(( 28 * 86400 )) ] && return 0
  if [ "${day:8:2}" = 01 ]; then
    # the first of the month: kept for the three newest months
    local months=$(( ( $(date -u -d "@$now" +%Y) * 12 + 10#$(date -u -d "@$now" +%m) ) - ( 10#${day:0:4} * 12 + 10#${day:5:2} ) ))
    [ "$months" -lt 3 ] && return 0
  fi
  return 1
}

# ---------------------------------------------------------------- the dump, in one snapshot with its counts
COUNT_SQL="select coalesce(json_agg(json_build_object('schema', n.nspname, 'table', c.relname, 'rows',
    (xpath('/row/c/text()', query_to_xml(format('select count(*) as c from %I.%I', n.nspname, c.relname), false, true, '')))[1]::text::bigint)
    order by n.nspname, c.relname), '[]'::json)
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
 where c.relkind in ('r', 'p') and n.nspname not in ('pg_catalog', 'information_schema', 'extensions', 'pg_toast')
   and n.nspname not like 'pg\\_temp%' and not c.relispartition"
MIGRATION_SQL="select coalesce((select max(number) from app.schema_migrations), 0)"

# dump_one <slug> <dir>: writes <dir>/dump.pgc and <dir>/manifest.json
dump_one() {
  local s="$1" w="$2" db code snap counts mig t0 ver
  db=$(reg_get "$s" db); code=$(reg_get "$s" code); t0=$(date +%s)
  install -d -m 700 "$w"
  # One repeatable-read transaction exports its snapshot; pg_dump uses the same snapshot, and the row counts are
  # read in it, so they are exact for the dump (spec 5.1).
  coproc SNAP { pg_as "$s" backup psql -At 2>&1; }
  printf '%s\n' "begin isolation level repeatable read read only;" "select pg_export_snapshot();" >&"${SNAP[1]}"
  read -r -t 60 snap <&"${SNAP[0]}" || die "$s: no snapshot from Postgres"
  [[ "$snap" =~ ^[0-9A-F-]+$ ]] || die "$s: no snapshot from Postgres: $snap"
  printf '%s;\n' "$COUNT_SQL" >&"${SNAP[1]}"
  read -r -t 3600 counts <&"${SNAP[0]}" || die "$s: row counts were not read"
  printf '%s;\n' "$MIGRATION_SQL" >&"${SNAP[1]}"
  read -r -t 60 mig <&"${SNAP[0]}" || die "$s: migration number was not read"
  printf '%s;\n' "show server_version" >&"${SNAP[1]}"
  read -r -t 60 ver <&"${SNAP[0]}" || true
  jq -e 'type == "array"' <<<"$counts" > /dev/null || die "$s: row counts are not JSON: ${counts:0:200}"
  [[ "$mig" =~ ^[0-9]+$ ]] || die "$s: migration number is not a number: $mig"
  if ! pg_as "$s" backup pg_dump -Fc -Z 6 --snapshot="$snap" > "$w/dump.pgc"; then
    printf 'rollback;\n\\q\n' >&"${SNAP[1]}" || true
    rm -rf "$w"
    die "$s: pg_dump failed"
  fi
  printf 'commit;\n\\q\n' >&"${SNAP[1]}"
  wait "$SNAP_PID" 2>/dev/null || true
  jq -n --arg biz "$s" --arg db "$db" --arg stamp "$(basename "$w")" --arg ver "$ver" --argjson mig "$mig" \
    --argjson tables "$counts" --arg sha "$(sha256sum "$w/dump.pgc" | cut -d' ' -f1)" \
    --argjson bytes "$(stat -c %s "$w/dump.pgc")" --argjson secs "$(( $(date +%s) - t0 ))" \
    '{biz: $biz, db: $db, stamp: $stamp, server_version: $ver, migration: $mig, seconds: $secs,
      tables: $tables, table_count: ($tables | length), row_count: ([$tables[].rows] | add // 0),
      dump: {file: "dump.pgc", format: "custom", bytes: $bytes, sha256: $sha}}' > "$w/manifest.json"
}

# restore_check <slug> <dump> <manifest> [keep]: pg_restore into a scratch server, then every table and row count
# and the migration number against the manifest (spec 5.2). Leaves the JSON report in RC_REPORT (never call it in
# a $(...) subshell: the scratch server must be stopped by this shell); returns 1 on any difference.
restore_check() {
  local s="$1" dump="$2" man="$3" keep="${4:-}" db code got mig report t0
  db=$(reg_get "$s" db); code=$(reg_get "$s" code); t0=$(date +%s)
  RC_REPORT='{"ok":false,"error":"not run"}'
  if [ "$(sha256sum "$dump" | cut -d' ' -f1)" != "$(jq -r .dump.sha256 "$man")" ]; then
    RC_REPORT='{"ok":false,"error":"the dump does not match the checksum in its manifest"}'; return 1
  fi
  scratch_start "restore-$s"
  { db_role_sets "$s" random; db_render_roles "$s"; } | scratch_psql postgres > /dev/null
  printf 'create database %s owner %s_owner template template0;\n' "$db" "$code" | scratch_psql postgres > /dev/null
  if ! scratch_tool pg_restore -d "$db" < "$dump" > "$WORK_LOG" 2>&1; then
    RC_REPORT="{\"ok\":false,\"error\":\"pg_restore did not exit clean\",\"detail\":$(tail -n 5 "$WORK_LOG" | jq -Rs .)}"
    scratch_stop; return 1
  fi
  got=$(printf '%s;\n' "$COUNT_SQL" | scratch_psql "$db" -At)
  mig=$(printf '%s;\n' "$MIGRATION_SQL" | scratch_psql "$db" -At 2>/dev/null || echo 0)
  report=$(jq -n --argjson want "$(jq .tables "$man")" --argjson got "$got" --argjson wm "$(jq .migration "$man")" \
    --argjson gm "${mig:-0}" --argjson secs "$(( $(date +%s) - t0 ))" '
    ($got | map({key: "\(.schema).\(.table)", value: .rows}) | from_entries) as $g
    | [$want[] | select($g["\(.schema).\(.table)"] != .rows)
       | {table: "\(.schema).\(.table)", manifest: .rows, restored: $g["\(.schema).\(.table)"]}] as $diff
    | {ok: (($diff | length) == 0 and $wm == $gm), tables: ($want | length), rows: ([$want[].rows] | add // 0),
       migration_manifest: $wm, migration_restored: $gm, differences: $diff[:20], seconds: $secs}')
  RC_REPORT="$report"
  if [ "$keep" = keep ]; then
    say "scratch copy kept: $(scratch_address) dbname=$db (remove: docker rm -f $SCRATCH_NAME)"
    SCRATCH_NAME=""   # the exit trap leaves it running
  else
    scratch_stop
  fi
  jq -e .ok <<<"$report" > /dev/null
}

# backup_one <slug>: dump, restore test, encrypt, upload, wipe (or keep locally when no bucket is configured)
backup_one() {
  local s="$1" stamp w report status=ok enc_sha
  # a database with no migration yet (made, never deployed) holds nothing to keep
  if [ "$(pg_super "$(reg_get "$s" db)" -Atc "select to_regclass('app.schema_migrations') is not null")" != t ]; then
    say "$s: the database is still empty; nothing to dump"; return 0
  fi
  stamp=$(now_stamp); w="$B/work/$s/$stamp"
  WORK_LOG="$w.restore.log"
  dump_one "$s" "$w"
  restore_check "$s" "$w/dump.pgc" "$w/manifest.json" || status=failed
  report="$RC_REPORT"
  job_run backup-restore-test "$s" "$status" "$report"
  if [ "$status" != ok ]; then
    alert "backup-restore-test-$s" fault "$s: nightly restore test failed: $(jq -c '.error // .differences' <<<"$report" | cut -c1-200)"
    say "$s: restore test FAILED; the dump stays in $w for inspection"
    return 1
  fi
  alert "backup-restore-test-$s" clear "$s: restore test passes again"
  local summary; summary=$(jq -c '{stamp, migration, table_count, row_count, bytes: .dump.bytes, seconds}' "$w/manifest.json")
  if backup_configured; then
    age -R "$AGE_RECIPIENT" -o "$w/dump.age" "$w/dump.pgc"
    enc_sha=$(sha256sum "$w/dump.age" | cut -d' ' -f1)
    jq --arg sha "$enc_sha" --argjson bytes "$(stat -c %s "$w/dump.age")" --argjson rt "$report" \
      '.encrypted = {file: "dump.age", bytes: $bytes, sha256: $sha} | .restore_test = $rt' "$w/manifest.json" > "$w/manifest.json.new"
    mv "$w/manifest.json.new" "$w/manifest.json"
    rm -f "$w/dump.pgc"
    rcl copy "$w" "r2:$(bucket_name)/dumps/$s/$stamp" --include 'dump.age' --include 'manifest.json' --s3-no-check-bucket -q
    rm -rf "$w" "$WORK_LOG"
  else
    # no bucket yet: the newest three dumps stay on this server, unencrypted, root only
    install -d -m 700 "$B/local/$s"
    mv "$w" "$B/local/$s/$stamp"; rm -f "$WORK_LOG"
    find "$B/local/$s" -mindepth 1 -maxdepth 1 -type d | sort | head -n -3 | xargs -r rm -rf
    say "$s: WARNING: no backup bucket configured; the dump is kept on this server only ($B/local/$s/$stamp)"
  fi
  job_run backup-dump "$s" ok "$summary"
  date -u +%FT%TZ > "$STATE/backup-$s.last"
  say "$s: dump $stamp done"
}

# backup_prune [remote:bucket]: old dumps and configs out of the bucket (or the second one)
backup_prune() {
  local s stamp now at="${1:-}"; now=$(date +%s)
  backup_configured || return 0
  [ -n "$at" ] || at="r2:$(bucket_name)"
  for s in $(reg_slugs); do
    for stamp in $(rcl lsf --dirs-only "$at/dumps/$s/" 2>/dev/null | tr -d /); do
      dump_keep "$stamp" "$now" || { rcl purge "$at/dumps/$s/$stamp" -q && say "pruned dumps/$s/$stamp"; }
    done
  done
  for stamp in $(rcl lsf "$at/config/" 2>/dev/null | sort -r | tail -n +15); do
    rcl deletefile "$at/config/$stamp" -q
  done
}

# ---------------------------------------------------------------- config backup (on every deploy and nightly)
backup_config() {
  local stamp w
  backup_configured || { say "config backup skipped: no bucket configured"; return 0; }
  stamp=$(now_stamp); work_dir config; w="$WORK_DIR"
  tar -C "$A" -czf "$w/config.tar.gz" env caddy compose 2>/dev/null || tar -C "$A" -czf "$w/config.tar.gz" env
  age -R "$AGE_RECIPIENT" -o "$w/$stamp.tar.gz.age" "$w/config.tar.gz"
  rcl rcat "r2:$(bucket_name)/config/$stamp.tar.gz.age" < "$w/$stamp.tar.gz.age"
  say "config backup $stamp uploaded"
}

# ---------------------------------------------------------------- uploaded files (nightly 08:00 UTC)
# files_prune <remote path of old/>: replaced and deleted files are kept 30 days
files_prune() {
  local d
  while read -r d; do
    [[ "$d" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || continue
    if [ $(( $(date +%s) - $(date -u -d "$d" +%s) )) -gt $(( 30 * 86400 )) ]; then rcl purge "$1/$d" -q < /dev/null; fi
  done < <(rcl lsf --dirs-only "$1/" 2>/dev/null < /dev/null | tr -d /)
}
# files_send <slug> <day>: the encrypted copy, then every file compared with what the bucket holds. A file that arrives between the two
# is no fault: the pair runs once more before it counts as failed.
files_send() {
  local i
  for i in 1 2; do
    RCL_SEALED=1 RCL_VOLUME="$1-files:/files:ro" rcl sync /files "r2e:$1/current" --backup-dir "r2e:$1/old/$2" --s3-no-check-bucket --fast-list -q < /dev/null &&
      RCL_SEALED=1 RCL_VOLUME="$1-files:/files:ro" rcl cryptcheck /files "r2e:$1/current" --one-way -q < /dev/null && return 0
    [ "$i" = 2 ] || sleep 5
  done
  return 1
}
# files_unseal_old <remote:bucket> <slug>: the readable copy from before the encryption goes once an encrypted one is there; its older
# versions go after their 30 days
files_unseal_old() {
  if rcl_has "$1/files-enc/$2/current" && rcl_has "$1/files/$2/current"; then
    if rcl purge "$1/files/$2/current" -q < /dev/null; then say "$2: the unencrypted file copy is removed from ${1%%:*}"; else say "$2: the unencrypted file copy could not be removed (the next night tries again)"; fi
  fi
  files_prune "$1/files/$2/old"
}
# pb backup files: every app's volume <slug>-files to the bucket, or a copy on this server when there is no bucket yet
backup_files() {
  local s day stamp fails=0; day=$(date -u +%F)
  for s in $(reg_slugs); do
    docker volume inspect "$s-files" > /dev/null 2>&1 || continue
    if backup_configured; then
      if ! files_send "$s" "$day"; then
        alert "backup-files-$s" fault "$s: file backup failed"; job_run backup-files "$s" failed '{}'; fails=$((fails + 1)); continue
      fi
      files_prune "r2:$(bucket_name)/files-enc/$s/old"
      files_unseal_old "r2:$(bucket_name)" "$s"
    else
      stamp=$(now_stamp); install -d -m 700 "$B/local/$s-files"
      files_tool "$s" ro tar -C /files -czf "$B/local/$s-files/$stamp.tar.gz" . < /dev/null
      find "$B/local/$s-files" -maxdepth 1 -name '*.tar.gz' | sort | head -n -3 | xargs -r rm -f
      say "$s: WARNING: no backup bucket configured; the files are kept on this server only ($B/local/$s-files/$stamp.tar.gz)"
    fi
    alert "backup-files-$s" clear "$s: file backup works again"
    date -u +%FT%TZ > "$STATE/files-$s.last"
    job_run backup-files "$s" ok '{}'
  done
  backup_second || fails=$((fails + 1))
  [ "$fails" = 0 ]
}
# pb backup second: the first bucket's dumps, configs and files into the second one. A dump is only ever added here and pruned by its
# age, so one that vanished from the first bucket stays. Files follow the first bucket (an erased account is erased here too) and keep
# what was replaced or deleted for 30 days.
backup_second() {
  local from to s day has; day=$(date -u +%F)
  backup_configured && second_configured || return 0
  from="r2:$(bucket_name)"; to="s2:$(second_bucket)"
  if rcl copy "$from/dumps" "$to/dumps" -q < /dev/null && rcl copy "$from/config" "$to/config" -q < /dev/null; then
    for s in $(reg_slugs); do
      docker volume inspect "$s-files" > /dev/null 2>&1 || continue
      # an empty source is a fault of the first bucket, not a reason to empty this one
      has=0; rcl_has "$from/files-enc/$s/current" || has=$?
      case "$has" in 1) continue ;; 2) second_failed; return 1 ;; esac
      rcl sync "$from/files-enc/$s/current" "$to/files-enc/$s/current" --backup-dir "$to/files-enc/$s/old/$day" --fast-list -q < /dev/null || { second_failed; return 1; }
      files_prune "$to/files-enc/$s/old"
      files_unseal_old "$to" "$s"
    done
    backup_prune "$to" || say "pruning the second bucket failed (the next night tries again)"
    date -u +%FT%TZ > "$STATE/second.last"
    job_run backup-second cluster ok '{}'
    alert backup-second clear "the second copy of the backups works again"
  else second_failed; return 1; fi
}
second_failed() { job_run backup-second cluster failed '{}'; alert backup-second fault "the second copy of the backups failed"; }
# pb backup restore-files <slug> --yes [--day YYYY-MM-DD] [--local <stamp>]: puts the files back. It adds and replaces, and
# never deletes a file that is there now. --day brings back the versions replaced or deleted on that day.
# The readable copy from before the encryption is removed only after a whole encrypted one was compared, so while it is there it goes
# in first and the encrypted one on top: a first night that broke off half way never leaves files out.
backup_restore_files() {
  local s="${1:-}" yes="" day="" stamp="" from; reg_check "$s"; shift
  while [ $# -gt 0 ]; do case "$1" in --yes) yes=1; shift ;; --day) day="$2"; shift 2 ;; --local) stamp="$2"; shift 2 ;; *) die "restore-files: unknown $1" ;; esac; done
  [ -n "$yes" ] || die "add --yes to write into the volume $s-files"
  docker volume create "$s-files" > /dev/null
  if [ -n "$stamp" ]; then
    [[ "$stamp" =~ $STAMP_RE ]] && [ -f "$B/local/$s-files/$stamp.tar.gz" ] || die "no $B/local/$s-files/$stamp.tar.gz"
    files_tool "$s" rw tar -C /files -xzf "$B/local/$s-files/$stamp.tar.gz" < /dev/null
  else
    from=current
    if [ -n "$day" ]; then [[ "$day" =~ ^[0-9]{4}-[0-9]{2}-[0-9]{2}$ ]] || die "--day YYYY-MM-DD"; from="old/$day"; fi
    local found="" plain=0 sealed=0
    rcl_has "r2:$(bucket_name)/files/$s/$from" || plain=$?
    rcl_has "r2:$(bucket_name)/files-enc/$s/$from" || sealed=$?
    [ "$plain" != 2 ] && [ "$sealed" != 2 ] || die "the bucket could not be read, so nothing was put back. Try again"
    if [ "$plain" = 0 ]; then found=1; RCL_VOLUME="$s-files:/files" rcl copy "r2:$(bucket_name)/files/$s/$from" /files -q < /dev/null; fi
    if [ "$sealed" = 0 ]; then found=1; RCL_SEALED=1 RCL_VOLUME="$s-files:/files" rcl copy "r2e:$s/$from" /files -q < /dev/null; fi
    [ -n "$found" ] || die "the bucket holds no files of $s for $from"
  fi
  files_tool "$s" rw chown -R 1000:1000 /files < /dev/null   # the node user of the app image
  job_run backup-restore-files "$s" ok "{\"from\":\"${stamp:-$from}\"}"
  say "$s: $(files_tool "$s" ro find /files -type f < /dev/null | wc -l) files in the volume"
}

# ---------------------------------------------------------------- wal-g (cluster point in time)
# wal-g runs in a throwaway container that shares the postgres container's network and socket, as the postgres
# user's uid (peer authentication through the socket: the superuser has no network login), and sees the data
# directory at Postgres' own path, read only.
walg_export() { # wal-g's settings into the environment, and the docker flags that pass them by name (WALG_FLAGS)
  local v
  WALG_FLAGS=()
  for v in $(grep -oE '^[A-Z_][A-Z0-9_]*=' "$WALG_ENV" | tr -d '='); do export "$v=$(env_get "$WALG_ENV" "$v")"; WALG_FLAGS+=(-e "$v"); done
}
walg() (
  [ -s "$WALG_ENV" ] || die "wal-g is not configured (pb backup configure)"
  local uid
  uid=$(docker exec "$PG_CONTAINER" id -u postgres)
  walg_export
  # wal-g looks up the name of the user it runs as; the plain image does not know the database's user
  echo "postgres:x:$uid:$uid::/tmp:/bin/sh" > "$A/run/walg-passwd"; chmod 644 "$A/run/walg-passwd"
  docker run --rm -i --network "container:$PG_CONTAINER" -v "$A/run/walg-passwd:/etc/passwd:ro" --user "$uid" "${WALG_FLAGS[@]}" \
    -e PGHOST=/var/run/postgresql -e PGUSER="$PG_SUPERUSER" -e PGDATABASE=postgres -e PGDATA=/var/lib/postgresql/data \
    -v "$A/data/pg:/var/lib/postgresql/data:ro" -v "$A/run/pg-socket:/var/run/postgresql" -v "$A/backup/wal-spool:/wal-spool" \
    -v "$A/bin/wal-g:/usr/local/bin/wal-g:ro" -v /etc/ssl/certs:/etc/ssl/certs:ro -v "$B/pitr:$B/pitr" \
    "$WALG_RUN_IMAGE" /usr/local/bin/wal-g "$@"
)

# push the spooled WAL files, oldest first (pb-wal-push.timer, every minute)
backup_wal_push() {
  local f n=0
  [ -s "$WALG_ENV" ] || return 0
  exec 9> "$STATE/wal-push.lock"; flock -n 9 || return 0
  while IFS= read -r f; do
    # without its own stdin the container would read the rest of this list, and one file a minute would be sent
    if walg wal-push "/wal-spool/$f" < /dev/null > /dev/null 2> "$STATE/wal-push.err"; then rm -f "$B/wal-spool/$f"; n=$((n + 1))
    else
      alert wal-push fault "WAL push failed: $(tail -n 2 "$STATE/wal-push.err" | tr '\n' ' ' | cut -c1-200)"
      return 1
    fi
  done < <(find "$B/wal-spool" -maxdepth 1 -type f ! -name '.*' -printf '%f\n' | sort)
  if [ "$n" -gt 0 ]; then date -u +%FT%TZ > "$STATE/wal-push.last"; alert wal-push clear "WAL push works again"; fi
  return 0
}

# weekly base backup, keeping 2 and the WAL between them (pb-walg-base.timer, Sunday 08:30 UTC)
backup_base() {
  [ -s "$WALG_ENV" ] || { say "wal-g not configured: no base backup"; return 0; }
  exec 9> "$STATE/walg-base.lock"; flock -n 9 || die "a base backup is already running"
  local t0; t0=$(date +%s)
  if walg backup-push /var/lib/postgresql/data && walg delete retain FULL 2 --confirm; then
    date -u +%FT%TZ > "$STATE/walg-base.last"
    job_run backup-base cluster ok "{\"seconds\":$(( $(date +%s) - t0 ))}"
    alert walg-base clear "base backup works again"
  else
    job_run backup-base cluster failed '{}'
    alert walg-base fault "weekly base backup failed"
    return 1
  fi
}

# Point-in-time test (spec 5.2, monthly, by hand): the newest base backup plus every archived WAL file into a
# scratch data directory, replayed in a throwaway container with no network, to the end of the archive or to
# --target "YYYY-MM-DD HH:MM:SS+00". Prints the tables and rows of each database in the copy; --keep leaves it up.
backup_pitr_test() {
  local target="" keep="" name=pb-pitr-test w img uid i
  while [ $# -gt 0 ]; do case "$1" in --target) target="$2"; shift 2 ;; --keep) keep=1; shift ;; *) die "pitr-test: unknown $1" ;; esac; done
  w="$B/pitr"; img=$(docker inspect -f '{{.Config.Image}}' "$PG_CONTAINER")
  docker rm -f "$name" > /dev/null 2>&1 || true
  rm -rf "$w"; install -d -m 700 "$w"
  uid=$(docker exec "$PG_CONTAINER" id -u postgres); chown "$uid" "$w"
  pg_super postgres -Atc 'select pg_switch_wal()' > /dev/null; sleep 5; backup_wal_push
  walg backup-fetch "$w/data" LATEST
  touch "$w/data/recovery.signal"
  # max_connections: Postgres refuses to replay with fewer than the source had
  local rc=(-c archive_mode=off -c "restore_command=/usr/local/bin/wal-g wal-fetch %f %p" -c recovery_target_action=promote
    -c shared_buffers=256MB -c "max_connections=$(pg_super postgres -Atc 'show max_connections')" -c "hba_file=/etc/pb/pg_hba.conf")
  [ -n "$target" ] && rc+=(-c "recovery_target_time=$target")
  walg_export
  # it needs the network for wal-fetch (the bucket) but has no business network and no published port
  docker run -d --name "$name" --memory 1g "${WALG_FLAGS[@]}" -v "$w/data:/var/lib/postgresql/data" \
    -v "$A/data/pg-conf:/etc/pb:ro" -v "$A/bin/wal-g:/usr/local/bin/wal-g:ro" "$img" postgres "${rc[@]}" > /dev/null
  for i in $(seq 1 180); do
    docker exec -u postgres "$name" psql -XAtq -h /var/run/postgresql -U "$PG_SUPERUSER" -d postgres -c 'select not pg_is_in_recovery()' 2>/dev/null | grep -q t && break
    [ "$(docker inspect -f '{{.State.Running}}' "$name")" = true ] || { docker logs --tail 30 "$name" >&2; die "the copy stopped before it had replayed the changes"; }
    sleep 5
    [ "$i" = 180 ] && { docker logs --tail 30 "$name" >&2; die "recovery did not finish in 15 minutes"; }
  done
  local s db
  for s in $(reg_slugs); do
    db=$(reg_get "$s" db)
    printf '%s;\n' "$COUNT_SQL" | docker exec -i -u postgres "$name" psql -XAtq -h /var/run/postgresql -U "$PG_SUPERUSER" -d "$db" 2>/dev/null |
      jq -c --arg db "$db" '{db: $db, tables: length, rows: ([.[].rows] | add // 0)}' || echo "{\"db\":\"$db\",\"missing\":true}"
  done
  if [ -n "$keep" ]; then say "kept: docker exec -it $name psql -U $PG_SUPERUSER (remove: docker rm -f $name; rm -rf $w)"
  else docker rm -f "$name" > /dev/null; rm -rf "$w"; fi
  job_run backup-pitr cluster ok "{\"target\":\"${target:-end}\"}"
}

# ---------------------------------------------------------------- configure (once; again to change keys)
# Reads JSON on stdin: endpoint, region (auto for R2), bucket, access_key_id, secret_access_key, and when rebuilding
# a server the saved keys: walg_key (hex) and age_recipient (the public key: `age-keygen -y` of the saved identity).
# Makes the age key pair and the wal-g key when they do not exist yet and prints the two private keys ONCE (the
# owner saves them in the password manager); the server keeps only the age public key and the wal-g key.
backup_configure() {
  local in v endpoint key ident=""
  in=$(cat); v() { jq -r --arg k "$1" '.[$k] // empty' <<<"$in"; }
  endpoint=$(v endpoint); [[ "$endpoint" == http* ]] || endpoint="https://$endpoint"; endpoint="${endpoint%/}"
  # plain http only for the test's own bucket (infra/tests/server.test.sh)
  [[ "$endpoint" =~ ^http${PB_TEST_HTTP_BUCKET:-s}://[A-Za-z0-9.-]+(:[0-9]+)?$ ]] || die "configure: endpoint must be https://host"
  [[ "$(v bucket)" =~ ^[a-z0-9][a-z0-9.-]+$ ]] || die "configure: bucket"
  [ -n "$(v access_key_id)" ] && [ -n "$(v secret_access_key)" ] || die "configure: access_key_id and secret_access_key"
  install -d -m 700 "$B" "$B/work"
  install -d -m 755 "$B/flag"
  key=$(v walg_key); [ -n "$key" ] || key=$(env_get "$WALG_ENV" WALG_LIBSODIUM_KEY)
  [ -z "$key" ] || [[ "$key" =~ ^[0-9a-f]{64}$ ]] || die "configure: walg_key must be 64 hex characters"
  if [ -z "$key" ]; then key=$(rand_hex 32); ident=new; fi
  if [[ "$(v age_recipient)" =~ ^age1[0-9a-z]{58}$ ]]; then v age_recipient > "$AGE_RECIPIENT"; chmod 644 "$AGE_RECIPIENT"; fi
  local f; f=$(mktemp "$B/walg.env.XXXXXX")
  {
    echo "# wal-g and bucket settings (pb backup configure). Secret."
    echo "WALG_S3_PREFIX='s3://$(v bucket)/walg'"
    echo "AWS_ENDPOINT='$endpoint'"
    echo "AWS_REGION='$(v region | sed 's/^$/auto/')'"
    echo "AWS_S3_FORCE_PATH_STYLE='true'"
    echo "AWS_ACCESS_KEY_ID='$(v access_key_id)'"
    echo "AWS_SECRET_ACCESS_KEY='$(v secret_access_key)'"
    echo "WALG_LIBSODIUM_KEY='$key'"
    echo "WALG_LIBSODIUM_KEY_TRANSFORM='hex'"
    echo "WALG_COMPRESSION_METHOD='zstd'"
    echo "WALG_UPLOAD_CONCURRENCY='4'"
    echo "BACKUP_FREE_BYTES='$(v free_bytes | sed 's/^$/10737418240/')'"
  } > "$f"
  chmod 600 "$f"; mv "$f" "$WALG_ENV"
  if [ ! -s "$AGE_RECIPIENT" ]; then
    local kp; kp=$(age-keygen 2>/dev/null)
    grep -o 'age1[0-9a-z]*' <<<"$kp" | head -n 1 > "$AGE_RECIPIENT"; chmod 644 "$AGE_RECIPIENT"
    echo "================ SAVE THESE TWO KEYS IN THE PASSWORD MANAGER NOW (shown once) ================"
    echo "BACKUP_AGE_IDENTITY (also the GitHub secret of the same name in the app repository):"
    grep '^AGE-SECRET-KEY-' <<<"$kp"
    [ "$ident" = new ] && { echo "BACKUP_WALG_KEY (wal-g's libsodium key, hex):"; echo "$key"; }
    echo "==============================================================================================="
  elif [ "$ident" = new ]; then
    echo "BACKUP_WALG_KEY (new; save it in the password manager): $key"
  fi
  rcl lsd "r2:$(bucket_name)" > /dev/null || die "the bucket did not answer with these settings"
  date -u +%FT%TZ > "$B/flag/enabled"; chmod 644 "$B/flag/enabled"
  pg_super postgres -Atc 'select pg_switch_wal()' > /dev/null 2>&1 || true
  walg backup-list 2>/dev/null | grep -q base_ || backup_base
  say "backups configured: bucket $(bucket_name)"
}

# The second bucket (once; again to change its key): JSON on stdin with endpoint, region, bucket, access_key_id, secret_access_key.
backup_configure_second() {
  local in v endpoint bucket f
  backup_configured || die "set up the first bucket before the second one (pb backup configure)"
  in=$(cat); v() { jq -r --arg k "$1" '.[$k] // empty' <<<"$in"; }
  endpoint=$(v endpoint); [[ "$endpoint" == http* ]] || endpoint="https://$endpoint"; endpoint="${endpoint%/}"; bucket=$(v bucket)
  [[ "$endpoint" =~ ^http${PB_TEST_HTTP_BUCKET:-s}://[A-Za-z0-9.-]+(:[0-9]+)?$ ]] || die "configure-second: endpoint must be https://host"
  [[ "$bucket" =~ ^[a-z0-9][a-z0-9.-]+$ ]] || die "configure-second: bucket"
  [ -n "$(v access_key_id)" ] && [ -n "$(v secret_access_key)" ] || die "configure-second: access_key_id and secret_access_key"
  [ "$endpoint/$bucket" != "$(env_get "$WALG_ENV" AWS_ENDPOINT)/$(bucket_name)" ] || die "configure-second: this is the first bucket; the second copy belongs with another company"
  f=$(mktemp "$B/second.env.XXXXXX")
  {
    echo "# the second bucket (pb backup configure-second). Secret."
    echo "ENDPOINT='$endpoint'"; echo "REGION='$(v region | sed 's/^$/auto/')'"; echo "BUCKET='$bucket'"
    echo "ACCESS_KEY_ID='$(v access_key_id)'"; echo "SECRET_ACCESS_KEY='$(v secret_access_key)'"
  } > "$f"
  chmod 600 "$f"
  # tried before it is kept: a wrong key never replaces one that works
  ( SECOND_ENV="$f"; rcl lsd "s2:$bucket" > /dev/null ) || { rm -f "$f"; die "the second bucket did not answer with these settings"; }
  mv "$f" "$SECOND_ENV"
  backup_second
  say "second copy configured: bucket $bucket"
}

backup_report() {
  local used free
  used=$(rcl size "r2:$(bucket_name)" --json | jq .bytes)
  free=$(env_get "$WALG_ENV" BACKUP_FREE_BYTES); free="${free:-10737418240}"
  for p in dumps walg files-enc files config; do printf '%-9s %s\n' "$p" "$(rcl size "r2:$(bucket_name)/$p" --json 2>/dev/null | jq -r '.bytes')"; done
  echo "total     $used of $free ($(( used * 100 / free ))%)"
  [ $(( used * 100 / free )) -lt 80 ] || { alert backup-bucket-size fault "backup bucket at $(( used * 100 / free ))% of its free size"; return 1; }
}

# ---------------------------------------------------------------- restore for real (spec 5.3, one database)
# The dump comes from the bucket (with the age private key) or, with --local, from the copies on this server.
backup_restore() {
  local s="${1:-}" stamp="${2:-}" ident="" yes="" here="" w db code report old color
  shift 2 || true
  while [ $# -gt 0 ]; do case "$1" in --identity) ident="$2"; shift 2 ;; --local) here=1; shift ;; --yes) yes=1; shift ;; *) die "restore: unknown $1" ;; esac; done
  reg_check "$s"; [[ "$stamp" =~ $STAMP_RE ]] || die "usage: pb backup restore <slug> <stamp> --identity <file> | --local [--yes]"
  db=$(reg_get "$s" db); code=$(reg_get "$s" code)
  if [ -n "$here" ]; then
    [ -f "$B/local/$s/$stamp/dump.pgc" ] || die "no $B/local/$s/$stamp/dump.pgc"
    install -d -m 700 "$B/work"; w=$(mktemp -d "$B/work/restore.XXXXXX"); CLEANUP_DIRS+=("$w")
    cp "$B/local/$s/$stamp/dump.pgc" "$B/local/$s/$stamp/manifest.json" "$w/"
  else
    [ -f "$ident" ] || die "--identity: the age private key file (paste it into a 0600 file; delete it afterwards)"
    install -d -m 700 "$B/work"; w=$(mktemp -d "$B/work/restore.XXXXXX"); CLEANUP_DIRS+=("$w")   # under $A: rclone's container sees only that
    rcl copy "r2:$(bucket_name)/dumps/$s/$stamp" "$w" -q
    [ "$(sha256sum "$w/dump.age" | cut -d' ' -f1)" = "$(jq -r .encrypted.sha256 "$w/manifest.json")" ] || die "dump.age does not match its manifest"
    age -d -i "$ident" -o "$w/dump.pgc" "$w/dump.age"
  fi
  [ "$(sha256sum "$w/dump.pgc" | cut -d' ' -f1)" = "$(jq -r .dump.sha256 "$w/manifest.json")" ] || die "the dump does not match its manifest"
  # first proven in a scratch server, then restored beside the live database
  WORK_LOG="$w/restore.log"
  restore_check "$s" "$w/dump.pgc" "$w/manifest.json" || die "the dump does not restore cleanly: $RC_REPORT"
  report="$RC_REPORT"
  say "verified in a scratch server: $(jq -c '{tables, rows, migration_restored}' <<<"$report")"
  [ -n "$yes" ] || die "add --yes to replace the live database $db (its containers stop for the swap)"
  printf 'drop database if exists %s_restored;\ncreate database %s_restored owner %s_owner template template0;\n' "$db" "$db" "$code" | pg_super postgres > /dev/null
  pg_super_tool pg_restore "${db}_restored" < "$w/dump.pgc" > "$w/restore-live.log" 2>&1 || die "pg_restore into ${db}_restored failed: $(tail -n 3 "$w/restore-live.log")"
  # stop the business, swap names in one transaction, re-apply settings and grants, start again
  color=$(web_color "$s"); [ -z "$color" ] || compose_project "$s" stop "web-$color" || true
  old="${db}_before_$(date -u +%Y%m%d%H%M%S)"
  pg_super postgres -Atc "select pg_terminate_backend(pid) from pg_stat_activity where datname in ('$db', '${db}_restored') and pid <> pg_backend_pid()" > /dev/null
  printf 'begin;\nalter database %s rename to %s;\nalter database %s_restored rename to %s;\ncommit;\n' "$db" "$old" "$db" "$db" | pg_super postgres > /dev/null
  cmd_db_create "$s"
  pg_super postgres -Atc "alter database $old connection limit 0" > /dev/null
  [ -z "$color" ] || compose_project "$s" up -d --wait --wait-timeout 180 "web-$color" || say "WARNING: $s did not start; pb up $s"
  job_run backup-restore "$s" ok "{\"stamp\":\"$stamp\",\"kept_as\":\"$old\"}"
  say "$db restored from $stamp; the replaced database is kept as $old (drop it once the business is checked)"
}

# ---------------------------------------------------------------- entry
cmd_backup() {
  local sub="${1:-}"; shift || true
  install -d -m 700 "$B" "$B/work" "$STATE"
  case "$sub" in
    run)
      local slugs=() spread="" s fails=0 first=1 all=""
      for a in "$@"; do case "$a" in --spread) spread=1 ;; *) reg_check "$a"; slugs+=("$a") ;; esac; done
      if [ "${#slugs[@]}" = 0 ]; then
        all=1
        # every database made so far (a copy that was never made has no password yet: nothing to dump, no alert)
        for s in $(reg_slugs); do [ -n "$(role_password "$s" backup)" ] && slugs+=("$s"); done
      fi
      for s in "${slugs[@]}"; do
        [ -z "$first" ] && [ -n "$spread" ] && sleep 240
        first=""
        # in a subshell (one database's failure must not stop the others), with its own cleanup
        if ! (trap cleanup_all EXIT; backup_one "$s"); then
          fails=$((fails + 1)); job_run backup-dump "$s" failed '{}'
          find "$B/work/$s" -mindepth 1 -maxdepth 1 -type d -empty -delete 2>/dev/null || true
          alert "backup-dump-$s" fault "$s: nightly dump failed"
        else
          alert "backup-dump-$s" clear "$s: nightly dump works again"
        fi
      done
      backup_config || fails=$((fails + 1))
      if [ -n "$all" ]; then backup_prune || say "pruning old copies failed (the next nightly run tries again)"; fi
      [ "$fails" = 0 ] ;;
    restore-test)
      local s="${1:-}" keep="" file="" man="" stamp w; reg_check "$s"; shift
      while [ $# -gt 0 ]; do case "$1" in --keep) keep=keep; shift ;; --file) file="$2"; shift 2 ;; --manifest) man="$2"; shift 2 ;; *) die "unknown $1" ;; esac; done
      if [ -z "$file" ]; then
        stamp=$(now_stamp); w="$B/work/$s/$stamp-test"; dump_one "$s" "$w"; file="$w/dump.pgc"; man="$w/manifest.json"
        [ -z "$keep" ] && CLEANUP_DIRS+=("$w")
      fi
      [ -f "$man" ] || man="$(dirname "$file")/manifest.json"
      WORK_LOG=$(mktemp); CLEANUP_DIRS+=("$WORK_LOG")
      local r st=ok; restore_check "$s" "$file" "$man" "$keep" || st=failed
      r="$RC_REPORT"; echo "$r"
      job_run backup-restore-test "$s" "$st" "$r"
      [ "$st" = ok ] || { alert "backup-restore-test-$s" fault "$s: restore test failed"; return 1; } ;;
    restore) backup_restore "$@" ;;
    configure) backup_configure ;;
    configure-second) backup_configure_second ;;
    second) second_configured || die "no second bucket (pb backup configure-second)"; backup_second ;;
    files) backup_files ;;
    restore-files) backup_restore_files "$@" ;;
    config) backup_config ;;
    wal-push) backup_wal_push ;;
    base) backup_base ;;
    pitr-test) backup_pitr_test "$@" ;;
    report) backup_report ;;
    keep) local now; now=$(date -u -d "${2:-now}" +%s); for st in $1; do if dump_keep "$st" "$now"; then echo "keep $st"; else echo "drop $st"; fi; done ;;
    *) die "usage: pb backup run|restore-test|restore|configure|configure-second|second|files|restore-files|config|wal-push|base|pitr-test|report" ;;
  esac
}
