#!/usr/bin/env bash
# The whole check, in the order CI runs it. Every step must pass before a push to main or a deploy.
#   PB_PGURL=postgresql://postgres@127.0.0.1:55409/postgres PORT=3109 scripts/check.sh
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
step() { echo; echo "=== $1"; }
step "text check (dashes, focused tests, secrets)"; bash node_modules/@almash/kit/bin/check-text.sh
step "check-in wording"; node node_modules/@almash/kit/bin/check-checkin-wording.mjs
step "learn check";                                npm run -s learn:check
step "old features";                               npm run -s check:old-features
step "copy check";                                 node tests/lint/copylint.mjs
step "agents (docs/agents and the last seed agree)";   node node_modules/@almash/kit/bin/agents-sql.mjs --check
step "migration guard";                            node node_modules/@almash/kit/bin/check-migrations.mjs
step "notification registry (REQ-030)";              node node_modules/@almash/kit/bin/check-notification-registry.mjs
step "notification map (REQ-120)";                 node node_modules/@almash/kit/bin/notification-map.mjs
step "emails";                                     node --experimental-strip-types --no-warnings emails/check.mjs
step "mail sign checks (SPF, DKIM, DMARC)";     node scripts/check-mail-auth.mjs
step "lint";                                       npx eslint --max-warnings=0 .
step "types";                                      npx tsc --noEmit
step "unit tests";                                 node --test --experimental-strip-types --no-warnings 'src/**/*.test.ts' 'scripts/*.test.mjs'
step "kit unit tests";                             bash scripts/kit-tests.sh
step "database suite";                             bash scripts/test-db.sh
step "build";                                      npm run -s build
step "smoke, SEO audit and end-to-end";            node --experimental-strip-types --no-warnings tests/lint/smoke.mjs
echo; echo "ALL CHECKS PASSED"
