#!/usr/bin/env bash
# The runner's half of a deploy (spec 8.2): run by a repository's `deploy` job after `check` passed, from the
# repository root, with the standalone build in place. It builds the image's final stage, sends it and the release
# bundle over SSH to the server's gate (the key may run only its own slug there), and starts the deploy.
#
#   infra/ci/deploy-app.sh deploy <slug>      build, upload, deploy (dump, drift check, migrate, switch, verify)
#   infra/ci/deploy-app.sh rollback <slug>
#
# Environment: DEPLOY_HOST (the server), DEPLOY_SSH_KEY (private key of deploy-<slug>), DEPLOY_KNOWN_HOSTS (the
# server's pinned host key line), GITHUB_SHA. Optional ENV_ADD: KEY='value' lines of third-party settings from the
# GitHub environment's secrets (merged into env/<slug>.env; server-made keys are never replaced).
# Files taken from the repository when present: infra/Dockerfile (else this repository's template), db/migrations,
# db/extensions.txt, infra/site.caddy, infra/pages.txt.
set -euo pipefail
action="${1:-}"; slug="${2:-}"
[[ "$slug" =~ ^[a-z][a-z0-9]{1,20}$ ]] || { echo "usage: deploy-app.sh deploy|rollback <slug>" >&2; exit 2; }
: "${DEPLOY_HOST:?}" "${DEPLOY_SSH_KEY:?}" "${DEPLOY_KNOWN_HOSTS:?}"
sha="${GITHUB_SHA:-$(git rev-parse HEAD)}"; sha="${sha:0:12}"
here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
t=$(mktemp -d); trap 'rm -rf "$t"' EXIT
install -m 600 /dev/null "$t/key"; printf '%s\n' "$DEPLOY_SSH_KEY" > "$t/key"
printf '%s\n' "$DEPLOY_KNOWN_HOSTS" > "$t/known_hosts"
gate() { ssh -i "$t/key" -o IdentitiesOnly=yes -o UserKnownHostsFile="$t/known_hosts" -o StrictHostKeyChecking=yes \
  -o ServerAliveInterval=30 "deploy-$slug@$DEPLOY_HOST" "$@"; }

case "$action" in
  deploy)
    dockerfile=infra/Dockerfile; [ -f "$dockerfile" ] || dockerfile="$here/../docker/app.Dockerfile"
    docker build -q -f "$dockerfile" --build-arg VERSION="$sha" -t "pb/$slug-web:$sha" . > /dev/null
    # the bundle: migrations, site file, key pages, third-party settings
    b="$t/bundle"; mkdir -p "$b"
    [ -d db/migrations ] && { mkdir -p "$b/db"; cp -r db/migrations "$b/db/"; [ -f db/extensions.txt ] && cp db/extensions.txt "$b/db/"; }
    [ -f infra/site.caddy ] && cp infra/site.caddy "$b/site.caddy"
    [ -f infra/pages.txt ] && cp infra/pages.txt "$b/pages.txt"
    [ -n "${ENV_ADD:-}" ] && { install -m 600 /dev/null "$b/env.add"; printf '%s\n' "$ENV_ADD" > "$b/env.add"; }
    tar -C "$b" -cf - . | gate "upload $slug-$sha.bundle.tar"
    docker save "pb/$slug-web:$sha" | zstd -q -T0 -10 | gate "upload $slug-$sha.tar.zst"
    gate "deploy $slug $slug-$sha.tar.zst" ;;
  rollback)
    gate "rollback $slug" ;;
  *) echo "usage: deploy-app.sh deploy|rollback <slug>" >&2; exit 2 ;;
esac
