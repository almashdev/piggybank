#!/usr/bin/env bash
# The kit's own unit tests, on the version this repo installs. Node does not read TypeScript inside node_modules, so a run there finds
# no test at all: the kit is copied to a temporary folder first. A run with no tests fails.
set -euo pipefail
cd "$(dirname "$0")/.."
root=$PWD
rm -rf /tmp/pb-kit-tests
mkdir /tmp/pb-kit-tests
cp -R node_modules/@almash/kit /tmp/pb-kit-tests/kit
ln -s "$root/node_modules" /tmp/pb-kit-tests/node_modules
cd /tmp/pb-kit-tests/kit
node --test --test-reporter=tap --experimental-strip-types --no-warnings 'src/**/*.test.ts' > /tmp/pb-kit-tests/out || { grep -A12 '^ *not ok' /tmp/pb-kit-tests/out | head -80; exit 1; }
n=$(sed -n 's/^# pass //p' /tmp/pb-kit-tests/out)
echo "${n:-0} kit tests passed"
[ "${n:-0}" -gt 0 ] || { echo "no kit test ran"; exit 1; }
