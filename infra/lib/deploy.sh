# shellcheck shell=bash
# pb deploy <slug> <image.tar.zst> [--bundle <dir>] and pb rollback <slug> (spec 8.2). Sourced by bin/pb.
#
# What CI sends (over SSH as deploy-<slug>, through bin/pb-ssh-gate; nothing is built on the server):
#   /opt/pb/images/<slug>/<slug>-<commit>.tar.zst          docker save | zstd of pb/<slug>-web:<commit>
#   /opt/pb/images/<slug>/<slug>-<commit>.bundle/          optional, beside it:
#       db/migrations/NNNN_*.sql, db/extensions.txt              applied after a dump and the drift check
#       site.caddy                                               installed as caddy/sites/<slug>.caddy
#       pages.txt                                                the key paths checked after the switch (default /)
#       env.add                                                  KEY='value' third-party settings merged into env/<slug>.env
#
# Blue/green: the app runs as <slug>-web-blue or <slug>-web-green, both answering to the network alias <slug>-web,
# which is Caddy's upstream. The new colour starts beside the old one, must be healthy within 60 seconds, then the
# old one stops: Caddy's next connection reaches the new container, and requests wait up to 30 s (lb_try_duration)
# instead of failing. A rollback is the same switch back to the image recorded as previous.

# keys made on the server: a deploy's env.add may not replace them (spec 10.2)
SERVER_KEYS_RE='^(DATABASE_URL|INTERNAL_DATABASE_URL|SUPABASE_ANON_KEY|SUPABASE_SERVICE_ROLE_KEY|JWT_SECRET|HUB_.*|.*_SECRET|.*_PASSWORD)$'

deploy_lock() { install -d -m 700 "$STATE"; exec 7> "$STATE/deploy-$1.lock"; flock -w 600 7 || die "another deploy of $1 is running"; }
web_image() { echo "pb/$1-web"; }

# web_start <project> <tag>: starts the other colour with that image, waits until healthy, stops the old colour
web_start() {
  local p="$1" tag="$2" old new d i st
  old=$(web_color "$p"); if [ "$old" = blue ]; then new=green; else new=blue; fi
  d=$(compose_dir "$p")
  [ "$p" = hub ] || biz_render "$p"
  touch "$d/.env"; chmod 644 "$d/.env"
  env_set "$d/.env" "WEB_IMAGE_$(echo "$new" | tr '[:lower:]' '[:upper:]')" "$(web_image "$p"):$tag"
  chmod 644 "$d/.env"
  compose_project "$p" rm -sf "web-$new" > /dev/null 2>&1 || true
  compose_project "$p" up -d --no-deps "web-$new"
  st=starting
  for i in $(seq 1 30); do
    st=$(docker inspect -f '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$p-web-$new" 2>/dev/null || echo missing)
    [ "$st" = healthy ] && break
    [ "$st" = unhealthy ] || [ "$st" = exited ] && break
    sleep 2
    [ "$i" = 30 ] && st="not healthy after 60 s"
  done
  if [ "$st" != healthy ]; then
    say "$p-web-$new is $st; its last lines:"; docker logs --tail 40 "$p-web-$new" 2>&1 | sed 's/^/  /' >&2 || true
    compose_project "$p" rm -sf "web-$new" > /dev/null 2>&1 || true
    return 1
  fi
  echo "$new" > "$STATE/web-$p.color"
  if [ -n "$old" ]; then compose_project "$p" stop -t 25 "web-$old" > /dev/null 2>&1 || true; compose_project "$p" rm -f "web-$old" > /dev/null 2>&1 || true; fi
  say "$p: $(web_image "$p"):$tag serving as $p-web-$new"
}

# caddy_install_site <slug> <file>: validated by the running Caddy before it is kept; a refused file is put back
caddy_install_site() {
  local s="$1" src="$2" dst="$A/caddy/sites/$1.caddy" prev=""
  install -d -m 755 "$A/caddy/sites"
  [ -f "$dst" ] && { prev=$(mktemp); cp -p "$dst" "$prev"; }
  install -m 644 "$src" "$dst"
  if docker exec caddy caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile > "$STATE/caddy-validate.log" 2>&1 &&
     docker exec caddy caddy reload --config /etc/caddy/Caddyfile --adapter caddyfile > /dev/null 2>&1; then
    [ -n "$prev" ] && rm -f "$prev"; say "Caddy serves sites/$s.caddy"; return 0
  fi
  if [ -n "$prev" ]; then mv "$prev" "$dst"; else rm -f "$dst"; fi
  say "Caddy refused sites/$s.caddy: $(tail -n 3 "$STATE/caddy-validate.log" | tr '\n' ' ')"; return 1
}

# site_render <slug> <out>: the template, when the bundle brings no site.caddy
site_render() {
  local s="$1" domain tmpl=biz
  [ "$s" = hub ] && tmpl=hub
  domain=$(env_get "$(compose_dir "$s")/.env" DOMAIN); [ "$s" = hub ] && domain="${PB_HUB_DOMAIN:-piggybank.cards}"
  sed -e "s/__SLUG__/$s/g" -e "s/__DOMAIN__/$domain/g" "$SHARE/caddy/sites/$tmpl.caddy.tmpl" > "$2"
  if ! { reg_has_service "$s" auth || reg_has_service "$s" rest || reg_has_service "$s" storage; }; then
    # no Supabase services: the api.<domain> block is left out
    sed -i '/^# api-begin/,/^# api-end/d' "$2"
  fi
}

# in_net <slug> <wget args>: a request from inside the business's network (Caddy is on every network)
in_net() { shift; docker exec caddy wget -q -T 10 "$@"; }

# verify_live <slug> <tag> <pages-file>: health, schema, key pages and headers; the signed internal health call
verify_live() {
  local s="$1" tag="$2" pages="$3" h ver schema dbs p hdr host problems=()
  h=$(in_net "$s" -O - "http://$s-web:3000/api/health" 2>/dev/null || true)
  ver=$(jq -r '.version // empty' <<<"$h" 2>/dev/null || true)
  schema=$(jq -r '.schema // empty' <<<"$h" 2>/dev/null || true); dbs=$(jq -r '.db_schema // empty' <<<"$h" 2>/dev/null || true)
  [ -n "$h" ] || problems+=("/api/health does not answer")
  [ -z "$h" ] || [ "$ver" = "$tag" ] || [ "${ver:0:12}" = "${tag:0:12}" ] || problems+=("/api/health version is '$ver', not $tag")
  [ -z "$h" ] || [ "$((10#${schema:-0}))" = "$((10#${dbs:--1}))" ] || problems+=("schema $schema but database at $dbs")
  while IFS= read -r p; do
    p="${p%%#*}"; p=$(echo "$p" | tr -d '[:space:]'); [ -n "$p" ] || continue
    hdr=$(docker exec caddy wget -S -q -T 10 -O /dev/null "http://$s-web:3000$p" 2>&1 || true)
    grep -q ' 200 ' <<<"$hdr" || problems+=("$p: not 200")
    grep -qi 'x-content-type-options' <<<"$hdr" || problems+=("$p: no x-content-type-options")
    grep -qi 'content-security-policy' <<<"$hdr" || problems+=("$p: no content-security-policy")
  done < <(if [ -f "$pages" ]; then cat "$pages"; else echo /; fi)
  # the public hostname, once its DNS reaches this server
  host=$(env_get "$(compose_dir "$s")/.env" DOMAIN 2>/dev/null || true)
  if [ -n "$host" ] && [[ "$host" != *.invalid ]] && getent hosts "$host" > /dev/null 2>&1; then
    curl -fsS -m 10 --resolve "$host:443:127.0.0.1" "https://$host/api/health" > /dev/null 2>&1 ||
      say "note: https://$host/api/health through Caddy did not answer (certificate or DNS not ready?)"
  fi
  # the hub's signed call (spec 7.1), when the hub's secret for this business exists
  local secret key ts sig
  secret=$(env_get "$(env_file hub)" "HUB_TO_$(echo "$s" | tr '[:lower:]' '[:upper:]')_SECRET")
  key=$(env_get "$(env_file hub)" "HUB_TO_$(echo "$s" | tr '[:lower:]' '[:upper:]')_KEY_ID")
  if [ -n "$secret" ] && [ "$s" != hub ]; then
    ts=$(date +%s)
    sig=$(printf '%s\n%s\n%s\n%s' "$ts" GET /internal/v1/health "$(printf '' | sha256sum | cut -d' ' -f1)" | openssl dgst -sha256 -hmac "$secret" | awk '{print $NF}')
    in_net "$s" -O /dev/null --header "x-pb-key: $key" --header "x-pb-timestamp: $ts" \
      --header "x-pb-signature: v1=$sig" "http://$s-web:3000/internal/v1/health" 2>/dev/null || problems+=("signed /internal/v1/health refused")
  fi
  if [ "${#problems[@]}" -gt 0 ]; then printf '[pb] verify: %s\n' "${problems[@]}" >&2; return 1; fi
  say "$s: verified (version $ver, schema $schema)"
}

# ses_report <slug>: says whether the app's email goes through Amazon SES, and names what is missing. Names only, never a
# value. People-asked email (account, card, concierge, staff) goes through SES only; marketing through Resend only.
ses_report() {
  local f ak sk resend region missing=()
  f=$(env_file "$1")
  ak=$(env_get "$f" AWS_SES_ACCESS_KEY_ID); sk=$(env_get "$f" AWS_SES_SECRET_ACCESS_KEY); resend=$(env_get "$f" RESEND_API_KEY)
  region=$(env_get "$f" AWS_SES_REGION)
  [ -n "$ak" ] || missing+=(AWS_SES_ACCESS_KEY_ID)
  [ -n "$sk" ] || missing+=(AWS_SES_SECRET_ACCESS_KEY)
  if [ "${#missing[@]}" -gt 0 ]; then
    say "WARNING email: Amazon SES is off for $1: ${missing[*]} not set in its env file, so account, card and staff email is held until they are"
  else
    say "$1: email: account, card, concierge and staff email goes through Amazon SES (region ${region:-ca-central-1})"
  fi
  if [ -n "$resend" ]; then say "$1: email: marketing goes through Resend"; else say "WARNING email: RESEND_API_KEY not set for $1, so marketing email is held"; fi
}

prune_images() {
  local s="$1" keep_tags
  # the newest three archives (and bundles); the image tags they hold stay loaded
  find "$A/images/$s" -maxdepth 1 -name "$s-*.tar.zst" -printf '%T@ %p\n' | sort -rn | tail -n +4 | cut -d' ' -f2- |
    while read -r f; do rm -rf "$f" "${f%.tar.zst}.bundle"; done
  keep_tags=$(find "$A/images/$s" -maxdepth 1 -name "$s-*.tar.zst" -printf '%f\n' | sed -e "s/^$s-//" -e 's/\.tar\.zst$//')
  docker images "$(web_image "$s")" --format '{{.Tag}}' | while read -r t; do
    grep -qxF "$t" <<<"$keep_tags" || docker rmi "$(web_image "$s"):$t" > /dev/null 2>&1 || true
  done
}

cmd_deploy() {
  local s="${1:-}" archive="${2:-}" bundle="" tag loaded prev t0
  reg_check "$s"; shift 2 || die "usage: pb deploy <slug> <image.tar.zst> [--bundle dir]"
  while [ $# -gt 0 ]; do case "$1" in --bundle) bundle="$2"; shift 2 ;; *) die "deploy: unknown $1" ;; esac; done
  archive=$(readlink -f "$archive"); [[ "$archive" == "$A/images/$s/"*.tar.zst ]] && [ -f "$archive" ] ||
    die "the archive must be a file in $A/images/$s/ ending .tar.zst"
  [ -n "$bundle" ] || bundle="${archive%.tar.zst}.bundle"
  [ -d "$bundle" ] || bundle=""
  deploy_lock "$s"; t0=$(date +%s)
  need zstd
  # 1. the image
  loaded=$(zstd -dc "$archive" | docker load | sed -n 's/^Loaded image: //p' | tail -n 1)
  [[ "$loaded" == "$(web_image "$s"):"* ]] || die "the archive holds '$loaded', expected $(web_image "$s"):<commit>"
  tag="${loaded##*:}"
  prev=$(cat "$STATE/web-$s.tag" 2>/dev/null || true)
  # 2. third-party settings from the deploy (never the server-made ones)
  if [ -n "$bundle" ] && [ -f "$bundle/env.add" ]; then
    local k v
    while IFS= read -r line; do
      [[ "$line" =~ ^([A-Z][A-Z0-9_]*)=\'?([^\']*)\'?$ ]] || continue
      k="${BASH_REMATCH[1]}"; v="${BASH_REMATCH[2]}"
      if [[ "$k" =~ $SERVER_KEYS_RE ]] && [ -n "$(env_get "$(env_file "$s")" "$k")" ]; then say "env.add: $k is made on the server; kept"; continue; fi
      env_set "$(env_file "$s")" "$k" "$v"
    done < "$bundle/env.add"
    rm -f "$bundle/env.add"
  fi
  # 3. restore point: config backup and a fresh dump of this database
  backup_config || say "config backup failed (deploy continues; the nightly one retries)"
  ( trap cleanup_all EXIT; backup_one "$s" ) || die "the pre-deploy dump of $s failed: nothing was changed"
  # 4. drift check, then migrations (a failure stops here with the old app serving)
  if [ -n "$bundle" ] && [ -d "$bundle/db/migrations" ]; then
    cmd_db_drift "$s" "$bundle/db" || { job_run deploy "$s" failed "{\"tag\":\"$tag\",\"stage\":\"drift\"}"; die "drift: the live database differs from its migrations; nothing was deployed"; }
    PB_ACTOR="deploy:$tag" cmd_migrate "$s" "$bundle/db" > /dev/null || die "migration failed; the old image keeps serving"
  fi
  # 5. the new container beside the old, then the switch
  if ! web_start "$s" "$tag"; then
    job_run deploy "$s" failed "{\"tag\":\"$tag\",\"stage\":\"health\"}"
    die "the new image did not become healthy; the old one keeps serving"
  fi
  [ -n "$prev" ] && [ "$prev" != "$tag" ] && echo "$prev" > "$STATE/web-$s.previous"
  echo "$tag" > "$STATE/web-$s.tag"
  # 6. Caddy's site file
  local site; site=$(mktemp); CLEANUP_DIRS+=("$site")
  if [ -n "$bundle" ] && [ -f "$bundle/site.caddy" ]; then cp "$bundle/site.caddy" "$site"; else site_render "$s" "$site"; fi
  caddy_install_site "$s" "$site" || say "the site file was refused; Caddy keeps the previous one"
  # 7. verify, or roll back by itself
  if ! verify_live "$s" "$tag" "${bundle:+$bundle/pages.txt}"; then
    job_run deploy "$s" failed "{\"tag\":\"$tag\",\"stage\":\"verify\"}"
    if [ -n "$prev" ]; then say "verification failed: rolling back to $prev"; cmd_rollback "$s" || true; fi
    die "deploy of $tag failed verification"
  fi
  ses_report "$s"
  prune_images "$s"
  job_run deploy "$s" ok "{\"tag\":\"$tag\",\"previous\":\"${prev:-}\",\"seconds\":$(( $(date +%s) - t0 ))}"
  say "$s: $tag deployed in $(( $(date +%s) - t0 ))s"
}

cmd_rollback() {
  local s="${1:-}" prev cur
  reg_check "$s"
  deploy_lock "$s"
  prev=$(cat "$STATE/web-$s.previous" 2>/dev/null || true); cur=$(cat "$STATE/web-$s.tag" 2>/dev/null || true)
  [ -n "$prev" ] || die "no previous version of $s is recorded"
  docker image inspect "$(web_image "$s"):$prev" > /dev/null 2>&1 || die "$(web_image "$s"):$prev is no longer on this server"
  web_start "$s" "$prev" || die "the previous image did not become healthy either; $(web_color "$s") keeps serving"
  echo "$prev" > "$STATE/web-$s.tag"; [ -n "$cur" ] && echo "$cur" > "$STATE/web-$s.previous"
  job_run rollback "$s" ok "{\"to\":\"$prev\",\"from\":\"${cur:-}\"}"
  say "$s rolled back to $prev (the schema stays: migrations are backward compatible by rule)"
}
