#!/usr/bin/env bash
# The whole check, in the order CI runs it. Every step must pass before a push to main or a deploy.
#   PB_PGURL=postgresql://postgres@127.0.0.1:55409/postgres PORT=3109 scripts/check.sh
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."
step() { echo; echo "=== $1"; }
step "text check (dashes, focused tests, secrets)"; bash packages/kit/bin/check-text.sh
step "check-in wording"; node packages/kit/bin/check-checkin-wording.mjs
step "learn check";                                npm run -s learn:check
step "copy check";                                 node tests/lint/copylint.mjs
step "migration guard";                            node packages/kit/bin/check-migrations.mjs
step "emails";                                     node --experimental-strip-types --no-warnings emails/check.mjs
step "lint";                                       npx eslint --max-warnings=0 .
step "types";                                      npx tsc --noEmit
step "unit tests";                                 node --test --experimental-strip-types --no-warnings 'src/**/*.test.ts' 'scripts/*.test.mjs' 'packages/ledger/src/*.test.ts'
step "kit unit tests";                             node --test --experimental-strip-types --no-warnings 'packages/kit/src/**/*.test.ts'
step "database suite";                             bash scripts/test-db.sh
step "build";                                      npx next build
step "smoke, SEO audit and end-to-end";            node --experimental-strip-types --no-warnings tests/lint/smoke.mjs
echo; echo "ALL CHECKS PASSED"
