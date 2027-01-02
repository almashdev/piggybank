#!/usr/bin/env bash
# Offsite restore test (spec 5.2), run by hand from GitHub (.github/workflows/restore-test.yml), never on the server: it
# proves that the copy in the bucket and the private key in the password manager bring the data back without the server.
# For every database in the bucket the newest encrypted dump is downloaded, its SHA-256 checked, decrypted with the age
# private key, restored into a scratch Postgres of the server's own version, and every table's row count and the migration
# number compared with its manifest. A database whose newest dump is older than 8 days fails. With BACKUP_WALG_KEY (the second saved
# key) the uploaded files are downloaded and decrypted too; without it that part says so and is skipped.
#
# Environment: BACKUP_AGE_IDENTITY (the age private key), BACKUP_S3_ENDPOINT, BACKUP_S3_BUCKET, BACKUP_S3_ACCESS_KEY_ID,
# BACKUP_S3_SECRET_ACCESS_KEY. Needs Docker, age and jq.
set -euo pipefail
umask 077
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
: "${BACKUP_AGE_IDENTITY:?}" "${BACKUP_S3_ENDPOINT:?}" "${BACKUP_S3_BUCKET:?}" "${BACKUP_S3_ACCESS_KEY_ID:?}" "${BACKUP_S3_SECRET_ACCESS_KEY:?}"
W=$(mktemp -d "${TMPDIR:-/tmp}/pb-offsite.XXXXXX")
export PB_SHARE="$ROOT" PB_HOME="$W/opt"
for f in common db backup; do
  # shellcheck source=/dev/null
  . "$ROOT/lib/$f.sh"
done
trap 'cleanup_all; rm -rf "$W"' EXIT
install -d -m 700 "$B"
{ echo "WALG_S3_PREFIX='s3://$BACKUP_S3_BUCKET/walg'"; echo "AWS_ENDPOINT='$BACKUP_S3_ENDPOINT'"; echo "AWS_REGION='${BACKUP_S3_REGION:-auto}'"
  echo "AWS_ACCESS_KEY_ID='$BACKUP_S3_ACCESS_KEY_ID'"; echo "AWS_SECRET_ACCESS_KEY='$BACKUP_S3_SECRET_ACCESS_KEY'"
  [ -z "${BACKUP_WALG_KEY:-}" ] || echo "WALG_LIBSODIUM_KEY='$BACKUP_WALG_KEY'"; } > "$WALG_ENV"
printf '%s\n' "$BACKUP_AGE_IDENTITY" > "$W/identity"
age-keygen -y "$W/identity" > "$AGE_RECIPIENT"

results=(); files=(); fails=0; now=$(date +%s); found=0
for s in $(reg_slugs); do
  stamp=$(rcl lsf --dirs-only "r2:$BACKUP_S3_BUCKET/dumps/$s/" 2>/dev/null | tr -d / | grep -E "$STAMP_RE" | sort | tail -n 1 || true)
  if [ -z "$stamp" ]; then results+=("{\"biz\":\"$s\",\"ok\":null,\"note\":\"no dump in the bucket (never made?)\"}"); continue; fi
  found=$((found + 1))
  age_h=$(( (now - $(date -u -d "${stamp:0:10} ${stamp:11:2}:${stamp:13:2}" +%s)) / 3600 ))
  d="$B/work/$s"; mkdir -p "$d"
  rcl copy "r2:$BACKUP_S3_BUCKET/dumps/$s/$stamp" "$d" -q
  if [ "$(sha256sum "$d/dump.age" | cut -d' ' -f1)" != "$(jq -r .encrypted.sha256 "$d/manifest.json")" ]; then
    r='{"ok":false,"error":"dump.age does not match its manifest"}'
  elif ! age -d -i "$W/identity" -o "$d/dump.pgc" "$d/dump.age" 2> /dev/null; then
    r='{"ok":false,"error":"decryption failed: BACKUP_AGE_IDENTITY is not the key of this bucket"}'
  else
    # shellcheck disable=SC2034  # read by restore_check
    WORK_LOG="$d/restore.log"
    restore_check "$s" "$d/dump.pgc" "$d/manifest.json" || true
    r="$RC_REPORT"
  fi
  [ "$age_h" -le 192 ] || r=$(jq -c --argjson h "$age_h" '.ok = false | .error = "newest dump is \($h) hours old"' <<<"$r")
  r=$(jq -c --arg biz "$s" --arg stamp "$stamp" '{biz: $biz, stamp: $stamp} + .' <<<"$r")
  jq -e .ok <<<"$r" > /dev/null || fails=$((fails + 1))
  results+=("$r"); echo "$r"
  rm -rf "$d"
  # the uploaded files: as many come back readable as the bucket holds
  if [ -z "${BACKUP_WALG_KEY:-}" ]; then files+=("| $s | not tested: BACKUP_WALG_KEY is not set |"); continue; fi
  want=$(rcl lsf -R --files-only "r2:$BACKUP_S3_BUCKET/files-enc/$s/current/" 2>/dev/null | wc -l); mkdir -p "$d"
  if [ "$want" = 0 ]; then files+=("| $s | no file in the bucket |")
  elif RCL_SEALED=1 rcl copy "r2e:$s/current" "$d" -q && [ "$(find "$d" -type f | wc -l)" = "$want" ]; then files+=("| $s | ok, $want files |")
  else files+=("| $s | FAILED: $(find "$d" -type f | wc -l) of $want files came back |"); fails=$((fails + 1)); fi
  rm -rf "$d"
done
summary=$(printf '%s\n' "${results[@]}" | jq -s '{databases: .}')
if [ -n "${GITHUB_STEP_SUMMARY:-}" ]; then
  { echo "### Offsite restore test"; echo; echo '| App | Dump | Result | Tables | Rows | Migration |'; echo '|---|---|---|---|---|---|'
    jq -r '.databases[] | "| \(.biz) | \(.stamp // "-") | \(if .ok == true then "ok" elif .ok == false then "FAILED: \(.error // (.differences | tostring))" else (.note // "-") end) | \(.tables // "-") | \(.rows // "-") | \(.migration_restored // "-") |"' <<<"$summary"
    echo; echo '| App | Uploaded files |'; echo '|---|---|'; printf '%s\n' "${files[@]}"
  } >> "$GITHUB_STEP_SUMMARY"
fi
[ "$found" -gt 0 ] || { echo "offsite restore test: no dump in the bucket"; exit 1; }
printf '%s\n' "${files[@]}"
echo "offsite restore test: $found restored, $fails failed"
[ "$fails" = 0 ]
