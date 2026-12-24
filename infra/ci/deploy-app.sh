#!/usr/bin/env bash
# The runner's half of a deploy (spec 8.2): run by a repository's `deploy` job after `check` passed, from the
# repository root, with the standalone build in place. It builds the image's final stage, sends it and the release
# bundle over SSH to the server's gate (the key may run only its own slug there), and starts the deploy.
#
#   infra/ci/deploy-app.sh deploy <slug>      build, upload, deploy (dump, drift check, migrate, switch, verify)
#   infra/ci/deploy-app.sh rollback <slug>
#
# Environment: DEPLOY_HOST (the server), DEPLOY_SSH_KEY (private key of deploy-<slug>), DEPLOY_KNOWN_HOSTS (the
# server's pinned host key line): the three values `pb deploy-key <slug>` prints; GITHUB_SHA.
# Files taken from the repository: infra/Dockerfile, db/migrations, db/extensions.txt, infra/site.caddy, infra/pages.txt.
set -euo pipefail
action="${1:-}"; slug="${2:-}"
[[ "$slug" =~ ^[a-z][a-z0-9]{1,20}$ ]] || { echo "usage: deploy-app.sh deploy|rollback <slug>" >&2; exit 2; }
: "${DEPLOY_HOST:?}" "${DEPLOY_SSH_KEY:?}" "${DEPLOY_KNOWN_HOSTS:?}"
sha="${GITHUB_SHA:-$(git rev-parse HEAD)}"; sha="${sha:0:12}"
t=$(mktemp -d); trap 'rm -rf "$t"' EXIT
install -m 600 /dev/null "$t/key"; printf '%s\n' "$DEPLOY_SSH_KEY" > "$t/key"
printf '%s\n' "$DEPLOY_KNOWN_HOSTS" > "$t/known_hosts"
gate() { ssh -i "$t/key" -o IdentitiesOnly=yes -o UserKnownHostsFile="$t/known_hosts" -o StrictHostKeyChecking=yes \
  -o ServerAliveInterval=30 "deploy-$slug@$DEPLOY_HOST" "$@"; }

case "$action" in
  deploy)
    docker build -q -f infra/Dockerfile --build-arg VERSION="$sha" -t "pb/$slug-web:$sha" . > /dev/null
    # the bundle: migrations, site file, key pages
    b="$t/bundle"; mkdir -p "$b/db"
    cp -r db/migrations db/extensions.txt "$b/db/"
    cp infra/site.caddy infra/pages.txt "$b/"
    tar -C "$b" -cf - . | gate "upload $slug-$sha.bundle.tar"
    docker save "pb/$slug-web:$sha" | zstd -q -T0 -10 | gate "upload $slug-$sha.tar.zst"
    gate "deploy $slug $slug-$sha.tar.zst" ;;
  rollback)
    gate "rollback $slug" ;;
  *) echo "usage: deploy-app.sh deploy|rollback <slug>" >&2; exit 2 ;;
esac
