# shellcheck shell=bash
# pb crawl: what Google and Bing met on the site, from Caddy's access log (REQ-785, ported from CarmaCars 6020 and the
# Almash crawl.sh; db/migrations/0052_crawl_watch.sql). `pb crawl` runs every minute (pb-crawl.timer). Caddy sees every request that
# Cloudflare did not answer from its cache, whatever the app behind it is, so this needs no code in the apps. Only
# crawlers whose address passes reverse and forward DNS (googlebot.com, google.com, search.msn.com) are counted.
# Sourced by bin/pb.

CRAWL_LOG_NAME="${PB_CRAWL_LOG:-caddy}"
CRAWL_SLOW_MS=5000

# The crawler lines of the last 3 whole minutes, once per run (docker logs -t prefixes each line with its UTC time).
crawl_collect() {
  local since; since=$(date -u -d '3 minutes ago' +%Y-%m-%dT%H:%M:00Z)
  docker logs -t --since "$since" "$CRAWL_LOG_NAME" 2>&1 | grep -iE 'googlebot|google-inspectiontool|bingbot' || true
}

# crawl_events <domain>: the crawler requests of one site as one JSON object a line, from docker log lines on stdin
crawl_events() {
  jq -R -c --arg dom "$1" '
    try (
      capture("^(?<t>[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}):[0-9]{2}[.0-9]*Z .*handled request\\s+(?<j>\\{.*\\})\\s*$")
      | (.j | fromjson) as $j
      | select((($j.request.host // "") | ascii_downcase) == $dom)
      | (($j.request.headers["User-Agent"] // [""])[0]) as $ua
      | select($ua | test("Googlebot|Google-InspectionTool|bingbot"; "i"))
      | { m: (.t + ":00Z"), ip: ($j.request.client_ip // $j.request.remote_ip // ""),
          e: (if ($ua | test("bingbot"; "i")) then "bing" else "google" end),
          status: ($j.status // 0), ms: ((($j.duration // 0) * 1000) | round),
          path: (($j.request.uri // "/") | split("?")[0]) }
    ) catch empty'
}

# crawl_ip_ok <ip>: 0 when the address is a verified crawler (reverse name under a crawler domain, and that name resolves back)
crawl_ip_ok() {
  local ip="$1" cache="$STATE/crawler-ips" hit name
  [[ "$ip" =~ ^[0-9a-fA-F.:]{3,45}$ ]] || return 1
  hit=$(awk -F'\t' -v ip="$ip" -v now="$(date +%s)" '$1 == ip && $3 > now {print $2}' "$cache" 2>/dev/null | tail -n 1)
  if [ -n "$hit" ]; then [ "$hit" = yes ]; return; fi
  name=$(timeout 3 getent hosts "$ip" 2>/dev/null | awk 'NR == 1 {print tolower($2)}')
  hit=no
  if [[ "$name" =~ \.(googlebot\.com|google\.com|search\.msn\.com)$ ]] && timeout 3 getent ahosts "$name" 2>/dev/null | awk '{print $1}' | grep -qxF "$ip"; then hit=yes; fi
  mkdir -p "$STATE"
  printf '%s\t%s\t%s\n' "$ip" "$hit" "$(( $(date +%s) + 86400 ))" >> "$cache"
  # the cache is small: addresses seen in the last day
  if [ "$(wc -l < "$cache")" -gt 2000 ]; then awk -F'\t' -v now="$(date +%s)" '$3 > now' "$cache" > "$cache.tmp" && mv "$cache.tmp" "$cache"; fi
  [ "$hit" = yes ]
}

# crawl_minutes <events-file>: the events of verified crawlers as the minutes app.heal_agent_crawl takes, a JSON array
crawl_minutes() {
  local ev="$1" ok="[]" ip
  while IFS= read -r ip; do
    if [ -n "$ip" ] && crawl_ip_ok "$ip"; then ok=$(jq -c --arg i "$ip" '. + [$i]' <<<"$ok"); fi
  done < <(jq -r '.ip' "$ev" | sort -u)
  jq -s -c --argjson ok "$ok" --argjson slow "$CRAWL_SLOW_MS" '
    map(select(.ip as $i | $ok | index($i)))
    | group_by([.m, .e])
    | map({ m: .[0].m, e: .[0].e, hits: length,
            e5xx: (map(select(.status >= 500)) | length),
            down: (map(select(.status == 502 or .status == 503 or .status == 504)) | length),
            app: (map(select(.status >= 500 and .status != 502 and .status != 503 and .status != 504)) | length),
            slow: (map(select(.ms >= $slow)) | length),
            ms_sum: (map(.ms) | add), ms_max: (map(.ms) | max),
            paths: (map(select(.status >= 500)
                        | { p: ((.path | gsub("[^A-Za-z0-9/._~%-]"; "_") | .[0:200]) | if . == "" then "/" else . end), s: .status })
                    | group_by([.p, .s]) | map([.[0].p, .[0].s, length]) | sort_by(-.[2]) | .[0:10]) })' "$ev"
}

# pb crawl: every business's crawler minutes of the last 3 whole minutes go to its database (app._crawl_store); the engine reads
# the problems from there (db/migrations/0052_crawl_watch.sql). The minutes go in as a psql variable, never spliced into the SQL.
cmd_crawl() {
  local s db dom ev minutes raw
  raw=$(crawl_collect)
  for s in $(reg_slugs biz); do
    db=$(reg_get "$s" db)
    dom=$(env_get "$(compose_dir "$s")/.env" DOMAIN)
    [ -n "$dom" ] || continue
    [ "$(pg_super "$db" -At -c "select to_regprocedure('app._crawl_store(jsonb,timestamptz)') is not null" 2>/dev/null)" = t ] || continue
    ev=$(mktemp); crawl_events "$dom" <<<"$raw" > "$ev" || true
    minutes=$(crawl_minutes "$ev") || minutes="[]"
    rm -f "$ev"
    pg_super "$db" -At -v p="$minutes" <<< "select app._crawl_store(:'p'::jsonb);" > /dev/null || say "crawl: $s minutes refused"
  done
}
