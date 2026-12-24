# Hosting

Owner rule (2026-11-13): no Vercel and no Cloudflare Workers. The site is a Next.js standalone Node server in one
container behind Caddy on the brand's own server, with Postgres on the same machine. Cloudflare is DNS and the
free proxy only.

| Piece | Where |
|---|---|
| Website | `next build` with `output: 'standalone'`, image from `infra/Dockerfile`, run as blue or green by `pb deploy` |
| TLS and compression | Caddy (`infra/caddy`), Let's Encrypt certificates |
| Database | The official Postgres 17 image in `infra/compose/pg` (CI tests on the same one); migrations in `db/migrations`, applied by `pb migrate` before the switch |
| Scheduled jobs | The minute tick inside the Node process (`src/instrumentation.ts`, `TICK=on`); `/api/tick` runs it on demand with the tick secret |
| Email | Amazon SES, for every email |
| Files | A Docker volume on the server's disk, mounted at `PB_FILES_DIR` (`src/server/files.ts`), copied to the bucket every night |
| Analytics | The site's own beacon (`/api/track`); nothing from a third party |
| Backups | `pb-backup`, WAL and files backup timers; a nightly restore test |
| Deploy | `.github/workflows/ci.yml`: all checks, then `infra/ci/deploy-app.sh` over SSH with the deploy key. A merge to `main` deploys once the variable `SERVER_READY` is `true` |
| Test copy | `pb up staging` on the same or another server (docs/runbooks/staging.md) |

Not used, by decision: Vercel (hosting, KV, Blob, Postgres, Analytics), Cloudflare Workers, Pages, R2, KV, D1 and
Cloudflare Email.

## If the server is lost

docs/runbooks/bootstrap.md, "Rebuild after losing the server". GitHub holds the code and the schema; the bucket holds the
data, the uploaded files and the settings; the password manager holds the two backup keys.
