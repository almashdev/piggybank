#!/usr/bin/env bash
# Test of lib/crawl.sh (REQ-074, CarmaCars REQ-785) on made-up Caddy log lines and a pretend getent: only verified crawlers of the site's own host
# are counted, the minute counts and the failing pages are right, a path cannot carry a character that breaks SQL.
#   infra/tests/crawl.test.sh
set -euo pipefail
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
W=$(mktemp -d /tmp/almash-crawl.XXXXXX); trap 'rm -rf "$W"' EXIT
mkdir -p "$W/bin" "$W/state"
# a pretend getent: 203.0.113.7 is Googlebot (name resolves back), 203.0.113.9 claims to be (name does not resolve back)
cat > "$W/bin/getent" <<'SH'
#!/usr/bin/env bash
case "$1 $2" in
  "hosts 203.0.113.7") echo "203.0.113.7 crawl-203-0-113-7.googlebot.com" ;;
  "hosts 203.0.113.9") echo "203.0.113.9 crawl-203-0-113-9.googlebot.com" ;;
  "hosts 203.0.113.50") echo "203.0.113.50 mail.example.test" ;;
  "ahosts crawl-203-0-113-7.googlebot.com") echo "203.0.113.7 STREAM crawl-203-0-113-7.googlebot.com" ;;
  "ahosts crawl-203-0-113-9.googlebot.com") echo "198.51.100.1 STREAM crawl-203-0-113-9.googlebot.com" ;;
  *) exit 2 ;;
esac
SH
chmod +x "$W/bin/getent"
export PATH="$W/bin:$PATH" STATE="$W/state"
# shellcheck source=../lib/crawl.sh
. "$ROOT/lib/crawl.sh"
fail() { echo "FAIL: $*" >&2; exit 1; }
line() { # <minute> <ip> <ua> <status> <seconds> <uri> [host]
  printf '2026-12-06T01:%s:12.345678901Z 2026/12/06 01:%s:12.345\tINFO\thttp.log.access.log0\thandled request\t{"request":{"remote_ip":"172.71.0.1","client_ip":"%s","method":"GET","host":"%s","uri":"%s","headers":{"User-Agent":["%s"]}},"duration":%s,"status":%s}\n' \
    "$1" "$1" "$2" "${7:-example.test}" "$6" "$3" "$5" "$4"
}
G='Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
{
  line 10 203.0.113.7 "$G" 200 0.05 /a
  line 10 203.0.113.7 "$G" 200 0.15 /b
  line 10 203.0.113.7 "$G" 502 0.01 '/rentals/x?y=1'
  line 10 203.0.113.7 "$G" 500 6.2 '/p$q;\"z'
  line 11 203.0.113.7 "$G" 503 0.01 /rentals/x
  line 10 203.0.113.9 "$G" 500 0.01 /fake
  line 10 203.0.113.50 "$G" 500 0.01 /fake2
  line 10 203.0.113.7 "$G" 500 0.01 /other-site example-2.test
  line 10 203.0.113.7 'Mozilla/5.0 (compatible; bingbot/2.0)' 200 0.02 /bing
} > "$W/raw"
crawl_events example.test < "$W/raw" > "$W/ev"
[ "$(wc -l < "$W/ev")" = 8 ] || fail "events: want 8 crawler lines of example.test (the other host out), got $(wc -l < "$W/ev")"
out=$(crawl_minutes "$W/ev")
q() { jq -r "$1" <<<"$out"; }
[ "$(q 'length')" = 3 ] || fail "want 3 minutes (google 10, google 11, bing 10), got $(q 'length'): $out"
[ "$(q '.[] | select(.m == "2026-12-06T01:10:00Z" and .e == "google") | .hits')" = 4 ] || fail "google 01:10 hits: $out"
[ "$(q '.[] | select(.m == "2026-12-06T01:10:00Z" and .e == "google") | "\(.e5xx) \(.down) \(.app) \(.slow)"')" = "2 1 1 1" ] || fail "google 01:10 failures: $out"
[ "$(q '.[] | select(.e == "bing") | .hits')" = 1 ] || fail "bing hits: $out"
[ "$(q '.[] | select(.m == "2026-12-06T01:11:00Z") | .down')" = 1 ] || fail "01:11 down: $out"
[ "$(q '.[] | select(.m == "2026-12-06T01:10:00Z" and .e == "google") | .ms_max')" = 6200 ] || fail "ms_max: $out"
[ "$(q '[.[].paths[][0]] | map(select(test("[$;\"?]"))) | length')" = 0 ] || fail "a path kept a character that can break SQL: $out"
[ "$(q '.[] | select(.m == "2026-12-06T01:10:00Z" and .e == "google") | .paths | map(.[0]) | sort | join(",")')" = "/p_q__z,/rentals/x" ] || fail "paths: $out"
# a lookup is remembered: the pretend getent is gone, the answers stay
rm "$W/bin/getent"
crawl_ip_ok 203.0.113.7 || fail "a verified address was not remembered"
crawl_ip_ok 203.0.113.9 && fail "an address whose name does not resolve back was accepted"
crawl_ip_ok 'x;rm -rf' && fail "a bad address was accepted"
# nothing in the log: an empty list, never an error
: > "$W/none"; [ "$(crawl_minutes "$W/none")" = "[]" ] || fail "empty log"
echo "crawl.sh: all checks passed"
