# PiggyBank on its own infrastructure

PiggyBank runs on its own server, its own Cloudflare account and, later, its own GitHub organisation. Nothing it needs at
run time is shared with any other business: not the database, not a secret, not a server, not a private network.

## What is already separate (checked 2026-11-21)

| Part | Where it lives | Shared with anything else? |
|---|---|---|
| Code | This repository; the kit and the ledger are vendored copies (`packages/kit`, `packages/ledger`), nothing is fetched from another repository at build time | No |
| Database | Its own Postgres container on its own server (`infra/compose/pg`), one database `piggybank`, roles `pb_*` | No |
| Secrets | `/opt/pb/env/*.env` on its own server (`pb secret set`), and the GitHub environment `production` of this repository | No |
| Web server | Caddy on its own server (`infra/caddy/Caddyfile`, `infra/site.caddy`) | No |
| Backups | `pb backup` nightly dump, WAL archive and files backup to PiggyBank's own bucket, encrypted with its own keys, a restore test every night (`infra/lib/backup.sh`, `infra/systemd/`) | No |
| Email | Its own SES account (and Resend for marketing) | No |
| Staff sign-in | This app's own sign-in with TOTP | No |
| Server alerts | The PiggyBank bot to a team chat (`ALERT_TELEGRAM_CHAT` in `/opt/pb/env/ops.env`), or a webhook of its own | No |

Removed in this release: the hub roles and calls the platform's server scripts still carried (`internal_ro`, the
`internal_api` schema, the signed job and alert calls to the hub, the hub deploy branch), and the helper was renamed
`infra/bin/pb` (the bootstrap installs that name).

## How the Almash hub reads PiggyBank

Only one way: `GET https://piggybank.cards/internal/v1/summary` with a bearer key.
- Scoped and read-only: that one route, GET only, counts and no personal data (`app.hub_summary`).
- Hashed: the server holds only the key's SHA-256 (`HUB_READ_KEY_SHA256`); the route compares in constant time, fails
  closed when it is not set, and is rate limited.
- Caddy answers 404 to every other `/internal` path and method before the app sees it. The old blanket 404 that also
  blocked the summary (audit finding 11) is replaced; `src/app/internal/v1/summary/caddy.test.ts` pins it.
- No VPN, no shared Docker network, no database link. Revoking it is one command: `pb secret unset HUB_READ_KEY_SHA256`.

## Staging

A second, smaller server (or the same server type) with `PB_STAGE=staging` in its env file and `issuer_mode` = fake.
The issuer simulator works only there and on a developer machine, never in production (`src/lib/stage.ts`).

## The move, step by step

| # | Who | Step |
|---|---|---|
| 1 | Owner | Create the GitHub organisation for PiggyBank and approve the Claude GitHub app on it. |
| 2 | Claude | Transfer this repository into it, recreate the `production` environment and its secrets, run CI once. |
| 3 | Owner | Create a separate Cloudflare account, add `piggybank.cards`, switch the registrar to its two nameservers, make an API token (Zone DNS edit, Zone settings edit, Turnstile edit). |
| 4 | Owner | Approve the server purchase below in PiggyBank's own provider account; share the address and the first login once. |
| 5 | Claude | `infra/bootstrap.sh` on the new server, `pb up pg`, `pb up edge`, the first `pb deploy piggybank`, the restore test, DNS records with the token, SSL mode Full (strict). |
| 6 | Owner | Save the two backup keys the bootstrap shows in the password manager. |
| 7 | Claude | Store the hub key's hash with `pb secret set HUB_READ_KEY_SHA256` and give the hub the key. |

## Server quote (to approve)

| Item | What | About |
|---|---|---|
| Production server | Hetzner Cloud CX32 or CPX32 class: 4 vCPU, 8 GB memory, 80 GB disk, EU or US region | EUR 7 to 11 a month |
| Staging server | Hetzner Cloud CX22 class: 2 vCPU, 4 GB | EUR 4 to 6 a month |
| Offsite backup bucket | Hetzner Object Storage or Backblaze B2, about 50 GB | USD 1 to 6 a month |
| Cloudflare | Free plan (DNS, proxy, Turnstile) | 0 |

Total about EUR 15 to 25 a month. Prices change; confirm the figure on the provider's order page before paying. Nothing
is bought until you approve it. Sizes in `infra/compose/pg/.env` are set for the server you choose at bootstrap.
