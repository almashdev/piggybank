#!/usr/bin/env bash
# Weekly offsite restore test (spec 5.2), run by .github/workflows/restore-test.yml on a GitHub runner, never on the
# server: for every database, the newest encrypted dump in the bucket is downloaded, its SHA-256 checked, decrypted
# with the age private key, restored into a scratch Postgres, and every table's row count and the migration number
# compared with its manifest. A database whose newest dump is older than 8 days fails ("missing").
#
# Environment: BACKUP_AGE_IDENTITY (the age private key), BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET, BACKUP_S3_ACCESS_KEY_ID,
# BACKUP_S3_SECRET_ACCESS_KEY; PG_BIN (Postgres 17 server binaries: the dumps are made by Postgres 17).
# Needs: rclone, age, jq, a `postgres` OS user; runs as root (sudo -E).
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
: "${BACKUP_AGE_IDENTITY:?}" "${BACKUP_S3_ENDPOINT:?}" "${BACKUP_S3_BUCKET:?}" "${BACKUP_S3_ACCESS_KEY_ID:?}" "${BACKUP_S3_SECRET_ACCESS_KEY:?}"
PG_BIN="${PG_BIN:-/usr/lib/postgresql/17/bin}"
W=$(mktemp -d /tmp/pb-offsite.XXXXXX); chmod 755 "$W"; install -d -m 1777 "$W/tmp"
export PATH="$PG_BIN:$PATH" PB_PG_MODE=local PB_SHARE="$ROOT" PB_HOME="$W/opt" PB_PG_RUNAS=postgres \
  PB_PG_BIN="$PG_BIN" TMPDIR="$W/tmp"
# shellcheck disable=SC1091
. "$ROOT/lib/common.sh"
# shellcheck disable=SC1091
. "$ROOT/lib/db.sh"
# shellcheck disable=SC1091
. "$ROOT/lib/backup.sh"
trap 'cleanup_all; rm -rf "$W"' EXIT
export RCLONE_CONFIG_R2_TYPE=s3 RCLONE_CONFIG_R2_PROVIDER=Cloudflare RCLONE_CONFIG_R2_ENDPOINT="$BACKUP_S3_ENDPOINT" \
  RCLONE_CONFIG_R2_REGION=auto RCLONE_CONFIG_R2_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY_ID" \
  RCLONE_CONFIG_R2_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_ACCESS_KEY" RCLONE_CONFIG_R2_NO_CHECK_BUCKET=true
[[ "$BACKUP_S3_ENDPOINT" == *r2.cloudflarestorage.com* ]] || export RCLONE_CONFIG_R2_PROVIDER=Other
install -m 600 /dev/null "$W/identity"; printf '%s\n' "$BACKUP_AGE_IDENTITY" > "$W/identity"

results=(); fails=0; now=$(date +%s)
for s in $(reg_slugs); do
  stamp=$(rclone lsf --dirs-only "r2:$BACKUP_S3_BUCKET/dumps/$s/" 2>/dev/null | tr -d / | grep -E '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{4}Z$' | sort | tail -n 1 || true)
  if [ -z "$stamp" ]; then results+=("{\"biz\":\"$s\",\"ok\":null,\"note\":\"no dump in the bucket (database not created yet?)\"}"); continue; fi
  age_h=$(( (now - $(date -u -d "${stamp:0:10} ${stamp:11:2}:${stamp:13:2}" +%s)) / 3600 ))
  d="$W/$s"; mkdir -p "$d"
  rclone copy "r2:$BACKUP_S3_BUCKET/dumps/$s/$stamp" "$d" -q
  r='{"ok":false,"error":"unknown"}'
  if [ "$(sha256sum "$d/dump.age" | cut -d' ' -f1)" != "$(jq -r .encrypted.sha256 "$d/manifest.json")" ]; then
    r='{"ok":false,"error":"dump.age does not match its manifest"}'
  elif ! age -d -i "$W/identity" -o "$d/dump.pgc" "$d/dump.age" 2> "$d/age.err"; then
    r="{\"ok\":false,\"error\":\"decryption failed: $(head -c 120 "$d/age.err" | tr -d '"\n')\"}"
  else
    WORK_LOG="$d/restore.log"
    restore_check "$s" "$d/dump.pgc" "$d/manifest.json" || true
    r="$RC_REPORT"
  fi
  [ "$age_h" -le 192 ] || r=$(jq -c --argjson h "$age_h" '.ok = false | .error = "newest dump is \($h) hours old"' <<<"$r")
  r=$(jq -c --arg biz "$s" --arg stamp "$stamp" '{biz: $biz, stamp: $stamp} + .' <<<"$r")
  jq -e .ok <<<"$r" > /dev/null || fails=$((fails + 1))
  results+=("$r"); echo "$r"
  rm -rf "$d"
done
summary=$(printf '%s\n' "${results[@]}" | jq -s '{ok: (map(select(.ok == false)) | length == 0), databases: .}')
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  { echo "### Offsite restore test"; echo; echo '| Business | Dump | Result | Tables | Rows | Migration |'; echo '|---|---|---|---|---|---|'
    jq -r '.databases[] | "| \(.biz) | \(.stamp // "-") | \(if .ok == true then "ok" elif .ok == false then "FAILED: \(.error // (.differences | tostring))" else (.note // "-") end) | \(.tables // "-") | \(.rows // "-") | \(.migration_restored // "-") |"' <<<"$summary"
  } >> "$GITHUB_STEP_SUMMARY"
fi
echo "offsite restore test: $fails failed"
[ "$fails" = 0 ]
