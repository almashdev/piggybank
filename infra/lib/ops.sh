# shellcheck shell=bash
# pb up | net | secret | env | admin | deploy-key | report | health (spec 1.5, 2.2, 2.3, 10.2, 11). Sourced by bin/pb.

# ---------------------------------------------------------------- networks (spec 2.2)
cmd_net() {
  local s name subnet have
  for s in $(reg_slugs); do
    name="net-$s"; subnet=$(reg_subnet "$s")
    have=$(docker network inspect -f '{{range .IPAM.Config}}{{.Subnet}}{{end}}' "$name" 2>/dev/null || true)
    if [ -z "$have" ]; then
      docker network create --driver bridge --subnet "$subnet" --label pb.slug="$s" "$name" > /dev/null
      say "network $name $subnet created"
    elif [ "$have" != "$subnet" ]; then
      die "network $name has subnet $have, expected $subnet (remove it with every container off it, then run again)"
    fi
  done
}

# ---------------------------------------------------------------- secrets (spec 10.2)
# pb secret new <file>/<NAME> [--bytes N] [--rotate]: 32 random bytes (hex) into env/<file>.env, mode 0600.
# Kept when it exists; --rotate keeps the old value as <NAME>_PREVIOUS (receivers accept both during a rotation).
# pb secret set <file>/<NAME>: a value someone else issued (an API key), read from the terminal without echo or from
# stdin, never from the command line (so it is not in the shell history). A name alone means file piggybank.
# pb secret unset <file>/<NAME>: removes it.
cmd_secret() {
  local sub="${1:-}" target="${2:-}" bytes=32 rotate="" file name f old v
  [[ "$target" == */* ]] || target="piggybank/$target"
  if [ "$sub" = set ] || [ "$sub" = unset ]; then
    file="${target%%/*}"; name="${target#*/}"
    [[ "$file" =~ ^[a-z0-9][a-z0-9-]{0,40}$ ]] && [[ "$name" =~ ^[A-Z][A-Z0-9_]{1,60}$ ]] || die "secret: give <file>/<NAME>, e.g. piggybank/BLOWFISH_API_KEY"
    f=$(env_file "$file")
    if [ "$sub" = unset ]; then
      [ -f "$f" ] && { install -m 600 /dev/null "$f.tmp"; grep -v "^$name=" "$f" > "$f.tmp" || true; mv "$f.tmp" "$f"; }
      say "$file/$name removed; then: pb up $file"; return 0
    fi
    if [ -t 0 ]; then read -r -s -p "Value for $file/$name (not shown): " v; echo; else IFS= read -r v; fi
    [ -n "$v" ] || die "secret: no value given"
    env_set "$f" "$name" "$v"; chmod 600 "$f"
    say "$file/$name set (not shown); then: pb up $file"; return 0
  fi
  [ "$sub" = new ] || die "usage: pb secret new|set|unset <file>/<NAME> [--bytes N] [--rotate]"
  shift 2 || true
  while [ $# -gt 0 ]; do case "$1" in --bytes) bytes="$2"; shift 2 ;; --rotate) rotate=1; shift ;; *) die "secret: unknown $1" ;; esac; done
  file="${target%%/*}"; name="${target#*/}"
  [[ "$file" =~ ^[a-z0-9][a-z0-9-]{0,40}$ ]] && [[ "$name" =~ ^[A-Z][A-Z0-9_]{1,60}$ ]] && [ "$file/$name" = "$target" ] ||
    die "secret: give <file>/<NAME>, e.g. piggybank/TELEGRAM_BOT_TOKEN"
  [[ "$bytes" =~ ^[0-9]+$ ]] && [ "$bytes" -ge 16 ] && [ "$bytes" -le 128 ] || die "secret: --bytes 16 to 128"
  f=$(env_file "$file"); old=$(env_get "$f" "$name")
  if [ -n "$old" ] && [ -z "$rotate" ]; then say "$file/$name exists; kept (use --rotate to replace it)"; return 0; fi
  [ -n "$old" ] && env_set "$f" "${name}_PREVIOUS" "$old"
  env_set "$f" "$name" "$(rand_hex "$bytes")"
  say "$file/$name $([ -n "$old" ] && echo rotated || echo made) (not shown); then: pb up $file"
}

# ---------------------------------------------------------------- compose projects
# compose_dir <project>: pg, edge or the app slug
compose_dir() {
  case "$1" in pg | edge) echo "$A/compose/$1" ;; *) echo "$A/compose/biz/$1" ;; esac
}
compose_project() { # <project> <compose args...>
  local p="$1" d; shift; d=$(compose_dir "$p")
  [ -f "$d/docker-compose.yml" ] || die "no compose file for $p in $d (pb up $p)"
  docker compose --project-directory "$d" -f "$d/docker-compose.yml" "$@"
}

# ---------------------------------------------------------------- sizes (compose/pg/sizes.conf)
# size_get <column>: that column of the row for this server's memory (PB_SIZE_GB overrides the measured memory)
size_get() {
  local gb="${PB_SIZE_GB:-}" f="$SHARE/compose/pg/sizes.conf" col
  [ -n "$gb" ] || gb=$(awk '/^MemTotal/ {printf "%d", $2 / 1048576 + 0.5}' /proc/meminfo)
  [ "$gb" -ge 4 ] || die "this server has $gb GB of memory; the smallest size is 4 GB (infra/compose/pg/sizes.conf)"
  col=$(awk -v c="$1" '$1 == "#" && $2 == "gb" {for (i = 2; i <= NF; i++) if ($i == c) print i - 1}' "$f")
  [ -n "$col" ] || die "size_get: unknown column $1"
  awk -v gb="$gb" -v col="$col" '/^[0-9]/ && $1 <= gb {v = $col} END {print v}' "$f"
}
# size_cpus <column>: a CPU limit, never above what the server has (Docker refuses more)
size_cpus() { awk -v want="$(size_get "$1")" -v have="$(nproc)" 'BEGIN {print (want + 0 < have + 0) ? want : have}'; }
# size_pg: the database settings for this server's memory, into compose/pg/.env
size_pg() {
  local f="$A/compose/pg/.env" k
  for k in mem_limit shm_size shared_buffers effective_cache_size work_mem maintenance_work_mem max_connections max_wal_size; do
    env_set "$f" "PG_$(tr '[:lower:]' '[:upper:]' <<<"$k")" "$(size_get "$k")"
  done
  env_set "$f" PG_CPUS "$(size_cpus cpus)"
  chmod 644 "$f"
}

# ---------------------------------------------------------------- the app's env file
# app_env <slug> <domain>: what the server makes by itself: the address, the stage and every random key (each made once,
# never printed). Keys someone else issues come later with `pb secret set`; `pb env <slug>` lists what is missing.
app_env() {
  local s="$1" domain="$2" f k; f=$(env_file "$s")
  env_set "$f" APP_URL "https://$domain"
  env_set "$f" APP_ENV "$(reg_stage "$s")"
  env_set "$f" PB_STAGE "$(reg_stage "$s")"
  env_set "$f" DATA_BACKEND postgres
  env_set "$f" TICK on
  for k in PB_COOKIE_SECRET PB_IP_SALT PB_KEY_ENC; do [ -n "$(env_get "$f" "$k")" ] || env_set "$f" "$k" "$(openssl rand -base64 32)"; done
  for k in TICK_SECRET TELEGRAM_WEBHOOK_SECRET FILE_LINK_SECRET; do ensure_secret "$f" "$k" 32; done
  # the test issuer signs its webhooks with this one (staging and local only)
  [ "$(reg_stage "$s")" = production ] || ensure_secret "$f" ISSUER_WEBHOOK_SECRET 32
  if [ -z "$(env_get "$f" VAPID_PRIVATE_KEY)" ]; then
    local pair; pair=$(vapid_pair)
    env_set "$f" VAPID_PUBLIC_KEY "${pair%% *}"
    env_set "$f" VAPID_PRIVATE_KEY "${pair##* }"
    env_set "$f" VAPID_SUBJECT "https://$domain"
  fi
}
# vapid_pair: a fresh web push key pair as "<public> <private>": the raw P-256 point and number, base64url
vapid_pair() {
  local der
  # the DER of an EC private key with this curve: the 32-byte number starts at byte 7, the 65-byte point is the end
  der=$(openssl ecparam -name prime256v1 -genkey -noout | openssl ec -outform DER 2>/dev/null | openssl base64 -A)
  printf '%s %s' "$(openssl base64 -d -A <<<"$der" | tail -c 65 | openssl base64 -A | tr '+/' '-_' | tr -d '=')" \
    "$(openssl base64 -d -A <<<"$der" | tail -c +8 | head -c 32 | openssl base64 -A | tr '+/' '-_' | tr -d '=')"
}

ENV_REQUIRED="APP_URL DATABASE_URL PB_COOKIE_SECRET PB_IP_SALT PB_KEY_ENC TICK_SECRET FILE_LINK_SECRET TELEGRAM_BOT_TOKEN
  TELEGRAM_WEBHOOK_SECRET TURNSTILE_SITE_KEY TURNSTILE_SECRET_KEY AWS_SES_ACCESS_KEY_ID AWS_SES_SECRET_ACCESS_KEY
  SES_SNS_TOPIC_ARN"
ENV_OPTIONAL="AWS_SES_REGION SES_INBOUND_TOPIC_ARN SES_INBOUND_BUCKET VAPID_PRIVATE_KEY GOOGLE_CLIENT_ID GOOGLE_CLIENT_SECRET BLOWFISH_API_URL BLOWFISH_API_KEY BLOWFISH_WEBHOOK_SECRET
  AMLBOT_ACCESS_ID AMLBOT_ACCESS_KEY TELEGRAM_CHANNEL_ID X_USER_TOKEN META_PAGE_TOKEN META_IG_TOKEN THREADS_TOKEN TIKTOK_TOKEN
  FCM_SERVICE_ACCOUNT APPLE_TEAM_ID ANDROID_CERT_SHA256 IOS_APP_STORE_ID APP_ANDROID_ALERT_BUTTONS AI_API_BASE AI_API_KEY"
# pb env [slug]: which settings the app has, by name only, never a value; exits 1 while a needed one is missing
cmd_env() {
  local s="${1:-piggybank}" f k miss=0; reg_check "$s"; f=$(env_file "$s")
  for k in $ENV_REQUIRED; do if [ -n "$(env_get "$f" "$k")" ]; then echo "set      $k"; else echo "MISSING  $k"; miss=$((miss + 1)); fi; done
  for k in $ENV_OPTIONAL; do if [ -n "$(env_get "$f" "$k")" ]; then echo "set      $k"; else echo "later    $k"; fi; done
  echo "$miss needed settings missing (docs/handoff/GO_LIVE.md says where each comes from)"
  [ "$miss" = 0 ]
}

# pb admin create <slug> <email> <name>: the first account, once (the database refuses a second). The app's container makes
# the first password and its hash; the password is shown here once and is stored nowhere.
cmd_admin() {
  local s="${2:-}" email="${3:-}" name="${4:-}" c out pw hash
  [ "${1:-}" = create ] && [ $# = 4 ] || die "usage: pb admin create <slug> <email> \"<name>\""
  reg_check "$s"
  [[ "$email" =~ ^[^[:space:]@\'\"]+@[^[:space:]@\'\"]+\.[a-zA-Z]{2,}$ ]] || die "admin: '$email' is not an email address"
  [ -n "$name" ] || die "admin: a name"
  c=$(web_color "$s"); [ -n "$c" ] || die "$s is not deployed yet: deploy first, then make the account"
  out=$(docker exec "$s-web-$c" node --no-warnings --experimental-strip-types scripts/bootstrap-owner.mjs --hash) || die "admin: the app could not make a password"
  pw=$(sed -n 1p <<<"$out"); hash=$(sed -n 2p <<<"$out")
  [[ "$hash" == scrypt* ]] || die "admin: no hash"
  b64() { printf '%s' "$1" | openssl base64 -A; }
  # as the app's own role, the way the app calls it; every value goes in as base64 on stdin
  printf "select app.bootstrap_owner(convert_from(decode('%s','base64'),'UTF8')::citext, convert_from(decode('%s','base64'),'UTF8'), convert_from(decode('%s','base64'),'UTF8'));\n" \
    "$(b64 "$email")" "$(b64 "$name")" "$(b64 "$hash")" | pg_as "$s" server psql -At > /dev/null 2> "$STATE/admin.err" ||
    die "the account was not made: $(mask_sql_errors < "$STATE/admin.err" | head -n 1)"
  say "super admin made for $s: sign in at $(env_get "$(env_file "$s")" APP_URL)/sign-in, then set up the authenticator and save the recovery codes"
  echo "First password (shown once): $pw"
}

# pb deploy-key <slug> [--host <address>]: a new SSH key for deploy-<slug>, which may run only the deploy gate for its slug.
# Prints the three values the GitHub environment needs, once; running it again replaces the key.
cmd_deploy_key() {
  local s="${1:-}" u host t; reg_check "$s"; u="deploy-$s"
  host="$(hostname -I 2>/dev/null | awk '{print $1}')"; [ "${2:-}" = --host ] && host="${3:-}"
  [[ "$host" =~ ^[A-Za-z0-9.:-]+$ ]] || die "deploy-key: --host <address>"
  id "$u" > /dev/null 2>&1 || die "no user $u (run infra/bootstrap.sh)"
  work_dir key; t="$WORK_DIR"
  ssh-keygen -q -t ed25519 -N '' -C "$u" -f "$t/key"
  install -d -m 700 -o "$u" -g "$u" "/home/$u/.ssh"
  { echo "# may run only the deploy gate for $s (infra/bin/pb-ssh-gate)"
    echo "restrict,command=\"sudo -n $A/bin/pb-ssh-gate $s\" $(cat "$t/key.pub")"; } > "$t/authorized_keys"
  install -m 600 -o "$u" -g "$u" "$t/authorized_keys" "/home/$u/.ssh/authorized_keys"
  echo "GitHub, Settings, Environments, $([ "$s" = staging ] && echo staging || echo production): three secrets (shown once)"
  echo "DEPLOY_HOST"; echo "$host"
  echo "DEPLOY_KNOWN_HOSTS"; echo "$host $(cut -d' ' -f1,2 /etc/ssh/ssh_host_ed25519_key.pub)"
  echo "DEPLOY_SSH_KEY"; cat "$t/key"
}

# biz_render <slug>: compose/biz/<slug>/docker-compose.yml from the template, and its .env (non-secret settings)
biz_render() {
  local s="$1" d; d=$(compose_dir "$s"); install -d -m 755 "$d"
  install -m 644 "$SHARE/compose/biz/docker-compose.yml" "$d/docker-compose.yml"
  env_set "$d/.env" SLUG "$s"
  env_set "$d/.env" WEB_MEM "$(size_get web_mem)"
  env_set "$d/.env" WEB_CPUS "$(size_cpus web_cpus)"
  [ -n "$(env_get "$d/.env" DOMAIN)" ] || env_set "$d/.env" DOMAIN "$s.invalid"
  chmod 644 "$d/.env"
  [ -f "$(env_file "$s")" ] || { install -d -m 700 "$ENV_DIR"; install -m 600 /dev/null "$(env_file "$s")"; }
}

# web_color <project>: the colour serving now (blue, green or empty)
web_color() { cat "$STATE/web-$1.color" 2>/dev/null || true; }

cmd_up() {
  local p="${1:-}" color d
  [ -n "$p" ] || die "usage: pb up <pg|edge|slug> [--domain example.com]"
  case "$p" in
    pg)
      cmd_net
      install -d -m 700 "$A/data/pg" "$B/wal-spool"
      install -d -m 755 "$B/flag"   # read by the postgres user inside the container
      install -d -m 755 "$A/data/pg-conf" "$A/run" "$A/run/pg-socket"
      ensure_secret "$(env_file pg)" POSTGRES_PASSWORD 32
      size_pg
      db_hba
      compose_project pg up -d --wait --wait-timeout 600
      local uid; uid=$(docker exec "$PG_CONTAINER" id -u postgres)
      chown "$uid" "$B/wal-spool" "$A/run/pg-socket"
      db_hba ;;
    edge)
      cmd_net
      install -d -m 755 "$A/caddy" "$A/caddy/sites" "$A/data/caddy"
      edge_cloudflare_ranges
      compose_project edge up -d --wait --wait-timeout 120 ;;
    *)
      reg_check "$p"; d=$(compose_dir "$p")
      if [ "${2:-}" = --domain ]; then
        [[ "${3:-}" =~ ^[a-z0-9.-]+\.[a-z]{2,}$ ]] || die "--domain: a domain name"
        install -d -m 755 "$d"; env_set "$d/.env" DOMAIN "$3"
        app_env "$p" "$3"
      fi
      cmd_net
      biz_render "$p"
      color=$(web_color "$p")
      [ -n "$color" ] || { say "$p: settings written; nothing to start yet (no image deployed)"; return 0; }
      compose_project "$p" up -d --wait --wait-timeout 180 "web-$color" ;;
  esac
  say "$p is up"
}

# Cloudflare's published ranges (spec 9): Caddy trusts the visitor headers only from them. Read now; the last good
# list is kept when Cloudflare cannot be reached.
edge_cloudflare_ranges() {
  local env="$A/compose/edge/.env" v4 v6
  v4=$(curl -fsS -m 15 https://www.cloudflare.com/ips-v4 2>/dev/null | tr '\n' ' ' || true)
  v6=$(curl -fsS -m 15 https://www.cloudflare.com/ips-v6 2>/dev/null | tr '\n' ' ' || true)
  if [[ "$v4" =~ ^([0-9./]+[[:space:]]*)+$ ]] && [ -n "$v6" ]; then
    touch "$env"; env_set "$env" CF_RANGES "$(echo "$v4 $v6" | tr -s ' ' | sed 's/ $//')"; chmod 644 "$env"
  elif [ -z "$(env_get "$env" CF_RANGES)" ]; then
    die "Cloudflare's address ranges could not be read and none are stored"
  else
    say "Cloudflare's ranges not reachable; keeping the stored list"
  fi
}

# ---------------------------------------------------------------- report (spec 1.5, 11)
cmd_report() {
  local mem_total mem_avail mem_pct disk_pct s db cores
  mem_total=$(awk '/MemTotal/ {print $2}' /proc/meminfo); mem_avail=$(awk '/MemAvailable/ {print $2}' /proc/meminfo)
  mem_pct=$(( (mem_total - mem_avail) * 100 / mem_total ))
  disk_pct=$(df --output=pcent "$A" | tail -n 1 | tr -dc 0-9)
  cores=$(nproc)
  echo "== server $(hostname) $(date -u +%FT%TZ)"
  echo "memory in use (without page cache): ${mem_pct}% of $(( mem_total / 1024 / 1024 )) GB"
  echo "load (1/5/15 min): $(cut -d' ' -f1-3 /proc/loadavg) on $cores cores"
  echo "disk: ${disk_pct}% used ($(df -h --output=used,size "$A" | tail -n 1 | tr -s ' '))"
  echo; echo "== containers"
  docker stats --no-stream --format 'table {{.Name}}\t{{.CPUPerc}}\t{{.MemUsage}}\t{{.MemPerc}}' 2>/dev/null || echo "docker not reachable"
  echo; echo "== connections per database"
  pg_super postgres -At -F' ' -c "select rpad(coalesce(datname, '(none)'), 16), count(*) from pg_stat_activity group by 1 order by 2 desc" || true
  pg_super postgres -At -c "select 'total ' || count(*) || ' of ' || current_setting('max_connections') ||
    case when count(*) > 180 then '  (above 180: add PgBouncer if this holds for a day)' else '' end from pg_stat_activity" || true
  echo; echo "== query time per database (pg_stat_statements)"
  local share first
  first=$(pg_super postgres -Atc "select datname from pg_database where datname = any (string_to_array('$(reg_slugs | while read -r s; do reg_get "$s" db; done | paste -sd,)', ',')) order by 1 limit 1" || true)
  share=$(pg_super "${first:-postgres}" -At -F' ' -c "select d.datname, round(100 * sum(s.total_exec_time) / nullif(sum(sum(s.total_exec_time)) over (), 0))
    from extensions.pg_stat_statements s join pg_database d on d.oid = s.dbid group by 1 order by 2 desc" 2>/dev/null || true)
  echo "${share:-pg_stat_statements not available}" | sed 's/$/%/'
  for s in $(reg_slugs); do
    db=$(reg_get "$s" db)
    pg_super postgres -At -c "select 1 from pg_database where datname = '$db'" | grep -q 1 || continue
    echo; echo "== top 5 queries in $db (total time)"
    printf '%s\n' "select round(s.total_exec_time) || ' ms total, ' || s.calls || ' calls, ' || round(s.mean_exec_time::numeric, 1) || ' ms mean'
      || case when s.mean_exec_time > 500 then '  SLOW' else '' end || E'\n    ' || left(regexp_replace(s.query, '\s+', ' ', 'g'), 140)
      from extensions.pg_stat_statements s join pg_database d on d.oid = s.dbid where d.datname = '$db'
      order by s.total_exec_time desc limit 5;" | pg_super "$db" -At 2>/dev/null || echo "    (pg_stat_statements not readable here)"
  done
  # one sample a day; a split signal holds when it is above its threshold in each of the last 7 samples (spec 1.5)
  local top_share; top_share=$(echo "$share" | awk 'NR == 1 {print $2 + 0}')
  install -d -m 700 "$STATE"
  local today; today=$(date -u +%F)
  grep -q "\"day\":\"$today\"" "$STATE/report.jsonl" 2>/dev/null ||
    jq -nc --arg day "$today" --argjson m "$mem_pct" --argjson d "$disk_pct" --argjson q "${top_share:-0}" \
      '{day: $day, mem: $m, disk: $d, top_db_share: $q}' >> "$STATE/report.jsonl"
  echo; echo "== split signals (7 days in a row)"
  tail -n 7 "$STATE/report.jsonl" | jq -s -r 'if length < 7 then "not enough days yet (\(length) of 7)" else
    [ (if all(.[]; .mem > 75) then "memory above 75%: order the next size (infra/compose/pg/sizes.conf)" else empty end),
      (if all(.[]; .disk > 70) then "disk above 70%: move file storage to object storage" else empty end),
      (if all(.[]; .top_db_share > 50) then "one database above 50% of query time" else empty end)
    ] | if length == 0 then "none" else .[] end end'
}

# ---------------------------------------------------------------- health (spec 11; pb-health.timer, every 2 min)
cmd_health() {
  local quiet="" faults=() oks=0 s c st want=() db f age pct
  [ "${1:-}" = --quiet ] && quiet=1
  fault() { faults+=("$1|$2"); echo "FAULT $2"; }
  okay() { oks=$((oks + 1)); [ -n "$quiet" ] || echo "ok    $1"; }

  # containers: what should run, from the registry and the deploy state
  want=("$PG_CONTAINER" caddy)
  for s in $(reg_slugs); do
    [ -n "$(web_color "$s")" ] && want+=("$s-web-$(web_color "$s")")
  done
  for c in "${want[@]}"; do
    st=$(docker inspect -f '{{.State.Status}}/{{if .State.Health}}{{.State.Health.Status}}{{else}}none{{end}}' "$c" 2>/dev/null || echo missing)
    case "$st" in running/healthy | running/none) okay "container $c" ;; *) fault "container-$c" "container $c is $st" ;; esac
  done
  # each app's /healthz through Caddy's networks
  for s in $(reg_slugs); do
    [ -n "$(web_color "$s")" ] || continue
    if docker exec caddy wget -q -T 5 -O /dev/null "http://$s-web:3000/healthz" 2>/dev/null; then okay "$s /healthz"
    else fault "healthz-$s" "$s /healthz does not answer"; fi
  done
  # Postgres answers in each database made so far
  for s in $(reg_slugs); do
    [ -n "$(role_password "$s" backup)" ] || continue
    db=$(reg_get "$s" db)
    if [ "$(PGCONNECT_TIMEOUT=10 pg_super "$db" -Atc 'select 1' 2>/dev/null)" = 1 ]; then okay "database $db"
    else fault "db-$s" "database $db does not answer"; fi
  done
  # disk
  pct=$(df --output=pcent "$A" | tail -n 1 | tr -dc 0-9)
  if [ "$pct" -lt 80 ]; then okay "disk ${pct}%"; else fault disk "disk ${pct}% used"; fi
  # WAL archiving: nothing waiting longer than 15 minutes, no failure newer than the last success
  if [ -s "$WALG_ENV" ]; then
    f=$(find "$B/wal-spool" -maxdepth 1 -type f ! -name '.*' -mmin +15 | head -n 1)
    if [ -n "$f" ]; then fault wal "WAL waiting over 15 minutes: $(basename "$f")"; else okay "WAL pushed"; fi
    st=$(pg_super postgres -Atc "select coalesce(last_failed_time > coalesce(last_archived_time, 'epoch'), false) from pg_stat_archiver" 2>/dev/null || echo f)
    if [ "$st" = t ]; then fault wal-archive "archive_command is failing"; else okay "archive_command"; fi
  else
    fault backup-not-configured "backups are not configured (pb backup configure)"
  fi
  # dumps: under 26 hours old for every database made so far
  for s in $(reg_slugs); do
    [ -n "$(role_password "$s" backup)" ] || continue
    f="$STATE/backup-$s.last"
    if [ -f "$f" ]; then age=$(( ( $(date +%s) - $(date -d "$(cat "$f")" +%s) ) / 3600 )); else age=999; fi
    if [ "$age" -lt 26 ]; then okay "dump $s ${age}h"; else fault "dump-$s" "newest dump of $s is ${age}h old"; fi
  done
  # uploaded files: copied under 26 hours ago for every deployed app
  for s in $(reg_slugs); do
    [ -n "$(web_color "$s")" ] || continue
    f="$STATE/files-$s.last"
    if [ -f "$f" ]; then age=$(( ( $(date +%s) - $(date -d "$(cat "$f")" +%s) ) / 3600 )); else age=999; fi
    if [ "$age" -lt 26 ]; then okay "files $s ${age}h"; else fault "files-$s" "newest file backup of $s is ${age}h old"; fi
  done
  # the second copy, at another company
  if second_configured; then
    f="$STATE/second.last"
    if [ -f "$f" ]; then age=$(( ( $(date +%s) - $(date -d "$(cat "$f")" +%s) ) / 3600 )); else age=999; fi
    if [ "$age" -lt 26 ]; then okay "second copy ${age}h"; else fault second-copy "the second copy of the backups is ${age}h old"; fi
  elif [ -s "$WALG_ENV" ]; then okay "no second copy of the backups yet (pb backup configure-second)"; fi
  # certificates: over 14 days left on every host Caddy serves
  local host end left port; port=$(env_get "$A/compose/edge/.env" HTTPS_PORT)
  for host in $(caddy_hosts); do
    end=$(echo | timeout 10 openssl s_client -connect "127.0.0.1:${port:-443}" -servername "$host" 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
    if [ -z "$end" ]; then fault "cert-$host" "no certificate served for $host"; continue; fi
    left=$(( ( $(date -d "$end" +%s) - $(date +%s) ) / 86400 ))
    if [ "$left" -gt 14 ]; then okay "certificate $host ${left}d"; else fault "cert-$host" "certificate of $host ends in ${left} days"; fi
  done
  [ -f /var/run/reboot-required ] && echo "note  a reboot is pending (do it by hand in a quiet hour)"

  # alerts: once per fault, again when it clears (common.sh alert)
  local fk k now_keys=" "
  for fk in "${faults[@]}"; do k="health-${fk%%|*}"; now_keys="$now_keys$k "; alert "$k" fault "${fk#*|}"; done
  for f in "$STATE"/alerts/health-*; do
    [ -e "$f" ] || continue
    k=$(basename "$f"); [[ "$now_keys" == *" $k "* ]] || alert "$k" clear "recovered: ${k#health-}"
  done
  echo "health: $oks ok, ${#faults[@]} faults"
  [ "${#faults[@]}" = 0 ]
}

# caddy_hosts: the site addresses in caddy/sites/*.caddy (not wildcards, ports or on-demand catch-alls)
caddy_hosts() {
  local f
  for f in "$A"/caddy/sites/*.caddy; do
    [ -f "$f" ] || continue
    grep -E '^[a-z0-9]' "$f" | grep -E '\{[[:space:]]*$' | sed 's/{[[:space:]]*$//' | tr ',' ' ' | tr -s ' ' '\n' |
      grep -E '^[a-z0-9.-]+\.[a-z]{2,}$' || true
  done | sort -u
}
