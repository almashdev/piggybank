# The app's image (spec 1.4, D1, 8.2 step 1). Built on GitHub's runner from the check job's `next build` (output:
# 'standalone'); nothing is built here but the final layer, and nothing is ever built on the server.
#
#   docker build -f infra/Dockerfile -t pb/<slug>-web:<commit> --build-arg VERSION=<commit> .
#
# The app answers GET /healthz (container health) and GET /api/health ({ok, biz, version, schema, db_schema}).
FROM node:22-bookworm-slim
ARG VERSION=dev
ENV NODE_ENV=production PORT=3000 HOSTNAME=0.0.0.0 NEXT_TELEMETRY_DISABLED=1 APP_VERSION=${VERSION}
WORKDIR /app
# the standalone server, its static files and public/; owned by root: the app cannot change its own code
COPY .next/standalone ./
COPY .next/static ./.next/static
COPY public ./public
# `pb admin create` makes the first password and its hash with these two files (Node only, no packages)
COPY scripts/bootstrap-owner.mjs ./scripts/bootstrap-owner.mjs
COPY src/lib/auth/password.ts ./src/lib/auth/password.ts
# a new volume mounted here takes this folder's owner
RUN install -d -o node -g node -m 700 /data/files /app/.next/cache
USER node
EXPOSE 3000
CMD ["node", "server.js"]
