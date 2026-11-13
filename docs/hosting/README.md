# Hosting

Owner rule (2026-11-13): no Vercel and no Cloudflare Workers. The site is a Next.js standalone Node server in one
container behind Caddy on the brand's own server, with Postgres on the same machine. Cloudflare is DNS and the
free proxy only.

| Piece | Where |
|---|---|
| Website | `next build` with `output: 'standalone'`, image from `infra/Dockerfile`, run as blue or green by `pb deploy` |
| TLS and compression | Caddy (`infra/caddy`), Let's Encrypt certificates |
| Database | Postgres in `infra/compose/pg`; migrations in `db/migrations`, applied by `pb migrate` before the switch |
| Scheduled jobs | The minute tick inside the Node process (`src/instrumentation.ts`, `TICK=on`); `/api/tick` runs it on demand with the tick secret |
| Email | Amazon SES for transactional and staff mail, Resend for marketing and as the fallback |
| Files | None stored in R1. From R2: the server's disk through the kit `storage` module |
| Analytics | The site's own beacon (`/api/track`); nothing from a third party |
| Backups | `pb-backup`, WAL and files backup timers; a nightly restore test |
| Deploy | `.github/workflows/ci.yml`: check, then `infra/ci/deploy-app.sh deploy piggybank` over SSH with the deploy key |

Not used, by decision: Vercel (hosting, KV, Blob, Postgres, Analytics), Cloudflare Workers, Pages, R2, KV, D1 and
Cloudflare Email.

## If the server is lost

Order a new server, run `infra/bootstrap.sh`, restore the newest backup with `pb backup restore`, deploy the last
green commit from GitHub, point the DNS record at the new address. GitHub holds the code and the schema; the
backup holds the data.
