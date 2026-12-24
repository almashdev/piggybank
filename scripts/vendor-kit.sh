#!/usr/bin/env bash
# Keeps the shared kit inside this repository, so nothing outside it is needed to install, build or test
# (docs/runbooks/move-org.md). It packs the kit that is installed now into vendor/ and points package.json and the lock file
# at that file. Run `npm ci` first. A newer kit later: install its tag, run this again.
#   scripts/vendor-kit.sh                       the website
#   scripts/vendor-kit.sh apps/piggybank-native the phone app
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")/.."; cd "${1:-.}"
kit=node_modules/@almash/kit
[ -f "$kit/package.json" ] || { echo "run npm ci first: $PWD/$kit is not there" >&2; exit 1; }
v=$(node -p "require('./$kit/package.json').version")
mkdir -p vendor; rm -f vendor/*-kit-*.tgz
file=$(npm pack "./$kit" --pack-destination vendor --ignore-scripts --silent | tail -n 1)
npm pkg set "dependencies.@almash/kit=file:vendor/$file"
npm install --package-lock-only --ignore-scripts --no-audit --no-fund > /dev/null
! grep -q '"resolved": "git+' package-lock.json || { echo "package-lock.json still names a git repository" >&2; exit 1; }
echo "kit $v is in $PWD/vendor/$file. Commit vendor/, package.json and package-lock.json, then run npm ci."
