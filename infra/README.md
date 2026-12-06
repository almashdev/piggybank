# Server files (own server, one app)

Copied from the platform's `infra/` and cut to one app: PiggyBank runs on its own server, with its own database,
backups and Caddy. Nothing here names or reaches another company's host.

| Path | What |
|---|---|
| `bootstrap.sh` | One run on a fresh Ubuntu server: Docker, the Postgres container, Caddy, firewall (22, 80, 443), backup, WAL, files backup and health timers, restore test |
| `businesses.conf` | The registry `bin/pb` reads: one line, `piggybank` (code `pb`, database `piggybank`, no extra services) |
| `bin/pb` | `pb up`, `pb deploy`, `pb migrate`, `pb secret set`, `pb backup`, `pb health` |
| `compose/{pg,biz,edge}` | Postgres, the app (blue and green, one at a time), Caddy |
| `caddy/` | Global Caddyfile and the site template |
| `systemd/` | `pb-backup`, `pb-wal-push`, `pb-walg-base`, `pb-files-backup`, `pb-health`, `pb-crawl`, `pb-report` timers |
| `Dockerfile` | The app image: the standalone Next.js server from `next build` |
| `pg/create-db.sql.tmpl` | Roles and the database, as the migrations expect them (`service_role` holds the function grants) |

The app container needs `TICK=on` (the minute tick runs inside the server process) and `DATA_BACKEND=postgres` with
`DATABASE_URL` for the login role that is a member of `service_role`.

Status: copied and renamed, shell syntax checked. It has not run on a server yet; the first run is
`bootstrap.sh` on the new server (docs/handoff/OWNER_STEPS.md, step 2).

Before the first run, size `compose/pg/.env` for the server you ordered: the values copied here are for a 24 GB machine.
