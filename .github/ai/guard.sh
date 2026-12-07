#!/usr/bin/env bash
# Checks the commits the AI review made before ai-review.yml pushes them.
#   guard.sh <base> <head>     (run inside the brand repository)
# The workflow runs this file from main, never from the AI's tree, and it reads only git
# objects, so nothing the AI wrote runs here. It refuses:
#   - a change to CI, scripts, infra, package files, test runner config, the kit, apps' native setup, rules documents;
#   - a deleted test file; an added skip, only or fixme;
#   - a changed or deleted migration, or a new one with a bad name or a number already used;
#   - a commit without the AI-Fix: trailer line, or more than 20 commits.
set -uo pipefail
base="$1"; head="$2"; bad=0
refuse() { echo "ai-guard: $*"; bad=1; }

changed="$(git diff --no-renames --name-status "$base" "$head")"
paths="$(printf '%s\n' "$changed" | awk 'NF{print $NF}')"

prot="$(printf '%s\n' "$paths" | grep -E '^(\.github/|scripts/|infra/|packages/|apps/[^/]+/(package|scripts/)|(site/|hub/)?package(-lock)?\.json$|(site/|hub/)?(playwright|vitest|next|eslint)\.config\.|(site/|hub/)?tsconfig|db/tests/(00_|helpers)|CLAUDE\.md$|AGENTS\.md$|docs/owner/|docs/handoff/)' || true)"
[ -z "$prot" ] || refuse "not the AI's to change: $(echo $prot)"

del="$(printf '%s\n' "$changed" | awk '$1=="D"{print $2}' | grep -E '(/tests?/|\.test\.tsx?$|\.spec\.tsx?$)' || true)"
[ -z "$del" ] || refuse "test file deleted: $(echo $del)"

skips="$(git diff -U0 "$base" "$head" | grep -E '^\+' | grep -E '\btest\.(skip|only|fixme)\b|\b(it|describe)\.(skip|only)\b|\{ *(skip|only): *true' || true)"
[ -z "$skips" ] || refuse "skipped or focused test added: $skips"

mig="$(printf '%s\n' "$changed" | awk '$2 ~ /(^|\/)db\/migrations\//')"
printf '%s\n' "$mig" | awk 'NF && $1!="A"' | grep -q . && refuse "an existing migration was changed or deleted: $(printf '%s\n' "$mig" | awk 'NF && $1!="A"{print $2}' | paste -sd ' ' -)"
for f in $(printf '%s\n' "$mig" | awk '$1=="A"{print $2}'); do
  n="$(basename "$f")"; d="$(dirname "$f")"
  [[ "$n" =~ ^[0-9]{4}_[a-z0-9_]+\.sql$ ]] || { refuse "bad migration name $n"; continue; }
  git ls-tree --name-only "$base" "$d/" | sed 's#.*/##' | grep -q "^${n:0:4}_" && refuse "migration number ${n:0:4} is already used in $d"
done

count="$(git rev-list --count "$base..$head")"
[ "$count" -le 20 ] || refuse "$count commits (20 at most)"
for c in $(git rev-list "$base..$head"); do
  git log -1 --format=%B "$c" | grep -q '^AI-Fix: ' || refuse "commit $(git rev-parse --short "$c") has no AI-Fix: trailer"
done

[ $bad = 0 ] && echo "ai-guard: passed ($count commits)" || echo "ai-guard: refused"
exit $bad
