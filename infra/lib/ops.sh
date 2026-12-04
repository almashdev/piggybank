# shellcheck shell=bash
# pb up | net | secret | report | health (spec 1.5, 2.2, 2.3, 10.2, 11). Sourced by bin/pb.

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
# pb secret unset <file>/<NAME>: removes it (for example the hub key's hash, which ends the hub's read access).
cmd_secret() {
  local sub="${1:-}" target="${2:-}" bytes=32 rotate="" file name f old v
  [[ "$target" == */* ]] || target="piggybank/$target"
  if [ "$sub" = set ] || [ "$sub" = unset ]; then
    file="${target%%/*}"; name="${target#*/}"
    [[ "$file" =~ ^[a-z0-9][a-z0-9-]{0,40}$ ]] && [[ "$name" =~ ^[A-Z][A-Z0-9_]{1,60}$ ]] || die "secret: give <file>/<NAME>, e.g. piggybank/BLOWFISH_API_KEY"
    f=$(env_file "$file")
    if [ "$sub" = unset ]; then
      [ -f "$f" ] && { install -m 600 /dev/null "$f.tmp"; grep -v "^$name=" "$f" > "$f.tmp" || true; mv "$f.tmp" "$f"; }
      say "$file/$name removed; restart what reads env/$file.env"; return 0
    fi
    if [ -t 0 ]; then read -r -s -p "Value for $file/$name (not shown): " v; echo; else IFS= read -r v; fi
    [ -n "$v" ] || die "secret: no value given"
    env_set "$f" "$name" "$v"; chmod 600 "$f"
    say "$file/$name set (not shown); restart what reads env/$file.env"; return 0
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
  say "$file/$name $([ -n "$old" ] && echo rotated || echo made) (not shown); restart what reads env/$file.env"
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

# biz_render <slug>: compose/biz/<slug>/docker-compose.yml from the template, and its .env (non-secret settings)
biz_render() {
  local s="$1" d profiles svc domain
  d=$(compose_dir "$s"); install -d -m 755 "$d"
  install -m 644 "$SHARE/compose/biz/docker-compose.yml" "$d/docker-compose.yml"
  profiles=""; for svc in auth rest storage; do reg_has_service "$s" "$svc" && profiles="$profiles,$svc"; done
  [ -f "$d/.env" ] || : > "$d/.env"
  chmod 644 "$d/.env"
  domain=$(env_get "$d/.env" DOMAIN)
  env_set "$d/.env" SLUG "$s"
  env_set "$d/.env" COMPOSE_PROFILES "${profiles#,}"
  [ -n "$domain" ] || { domain="$s.invalid"; env_set "$d/.env" DOMAIN "$domain"; }
  [ -n "$(env_get "$d/.env" SITE_URL)" ] || env_set "$d/.env" SITE_URL "https://$domain"
  [ -n "$(env_get "$d/.env" API_EXTERNAL_URL)" ] || env_set "$d/.env" API_EXTERNAL_URL "https://api.$domain"
  chmod 644 "$d/.env"
  [ -f "$(env_file "$s")" ] || { : > "$(env_file "$s")"; chmod 600 "$(env_file "$s")"; }
  [ -f "$(env_file "$s-supabase")" ] || { : > "$(env_file "$s-supabase")"; chmod 600 "$(env_file "$s-supabase")"; }
  [ -f "$(env_file "$s-auth")" ] || { : > "$(env_file "$s-auth")"; chmod 600 "$(env_file "$s-auth")"; }
  install -d -m 755 "$A/data/copies/$s"
  chown 1000:1000 "$A/data/copies/$s" 2>/dev/null || true   # the node user in node:22-bookworm-slim
  if reg_has_service "$s" storage; then install -d -m 750 "$A/data/storage/$s"; fi
}

# web_color <project>: the colour serving now (blue, green or empty)
web_color() { cat "$STATE/web-$1.color" 2>/dev/null || true; }

pg_first_start() { [ ! -f "$A/data/pg/PG_VERSION" ]; }

cmd_up() {
  local p="${1:-}" color svc=() s
  [ -n "$p" ] || die "usage: pb up <pg|edge|slug> [--domain example.com]"
  case "$p" in
    pg)
      cmd_net
      install -d -m 700 "$A/data/pg" "$B/wal-spool"
      install -d -m 755 "$B/flag"   # read by the postgres user inside the container
      install -d -m 755 "$A/data/pg-conf" "$A/run" "$A/run/pg-socket"
      ensure_secret "$(env_file pg)" POSTGRES_PASSWORD 32
      db_hba
      if pg_first_start; then
        # First start: the image's init scripts run under its own pg_hba.conf, then ours takes over (below)
        env_set "$(compose_dir pg)/.env" PG_HBA_FILE /etc/postgresql/pg_hba.conf
        chmod 644 "$(compose_dir pg)/.env"
        compose_project pg up -d --wait --wait-timeout 600
      fi
      env_set "$(compose_dir pg)/.env" PG_HBA_FILE /etc/pb/pg_hba.conf
      chmod 644 "$(compose_dir pg)/.env"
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
      reg_check "$p"; [ "$(reg_get "$p" kind)" = biz ] || die "$p is not a business"
      if [ "${2:-}" = --domain ]; then
        [[ "${3:-}" =~ ^[a-z0-9.-]+\.[a-z]{2,}$ ]] || die "--domain: a domain name"
        install -d -m 755 "$(compose_dir "$p")"; touch "$(compose_dir "$p")/.env"
        env_set "$(compose_dir "$p")/.env" DOMAIN "$3"
        env_set "$(compose_dir "$p")/.env" SITE_URL "https://$3"
        env_set "$(compose_dir "$p")/.env" API_EXTERNAL_URL "https://api.$3"
      fi
      cmd_net
      biz_render "$p"
      color=$(web_color "$p"); [ -n "$color" ] && svc=("web-$color")
      for s in auth rest storage; do reg_has_service "$p" "$s" && svc+=("$s"); done
      [ "${#svc[@]}" -gt 0 ] || { say "$p: nothing to start yet (no image deployed, no Supabase services)"; return 0; }
      compose_project "$p" up -d --wait --wait-timeout 180 "${svc[@]}" ;;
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
  local share
  share=$(pg_super postgres -At -F' ' -c "select d.datname, round(100 * sum(s.total_exec_time) / nullif(sum(sum(s.total_exec_time)) over (), 0))
    from extensions.pg_stat_statements s join pg_database d on d.oid = s.dbid group by 1 order by 2 desc" 2>/dev/null ||
    pg_super postgres -At -F' ' -c "select d.datname, round(100 * sum(s.total_exec_time) / nullif(sum(sum(s.total_exec_time)) over (), 0))
    from pg_stat_statements s join pg_database d on d.oid = s.dbid group by 1 order by 2 desc" 2>/dev/null || true)
  echo "${share:-pg_stat_statements not available}" | sed 's/$/%/'
  for s in $(reg_slugs); do
    db=$(reg_get "$s" db)
    pg_super postgres -At -c "select 1 from pg_database where datname = '$db'" | grep -q 1 || continue
    echo; echo "== top 5 queries in $db (total time)"
    printf '%s\n' "select round(s.total_exec_time) || ' ms total, ' || s.calls || ' calls, ' || round(s.mean_exec_time::numeric, 1) || ' ms mean'
      || case when s.mean_exec_time > 500 then '  SLOW' else '' end || E'\n    ' || left(regexp_replace(s.query, '\s+', ' ', 'g'), 140)
      from pg_stat_statements s join pg_database d on d.oid = s.dbid where d.datname = '$db'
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
    [ (if all(.[]; .mem > 75) then "memory above 75%: move the largest business to a second server" else empty end),
      (if all(.[]; .disk > 70) then "disk above 70%: move file storage to object storage" else empty end),
      (if all(.[]; .top_db_share > 50) then "one database above 50% of query time: move that business" else empty end)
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
    [ -f "$(compose_dir "$s")/docker-compose.yml" ] || continue
    for c in auth rest storage; do reg_has_service "$s" "$c" && want+=("$s-$c"); done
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
  # certificates: over 14 days left on every host Caddy serves
  local host end left
  for host in $(caddy_hosts); do
    end=$(echo | timeout 10 openssl s_client -connect 127.0.0.1:443 -servername "$host" 2>/dev/null | openssl x509 -noout -enddate 2>/dev/null | cut -d= -f2)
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
