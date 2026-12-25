# Server files

PiggyBank's own server: one machine with the app, its database, Caddy and the backups. Setting one up: docs/runbooks/bootstrap.md. Going live: docs/handoff/GO_LIVE.md.

| Path | What |
|---|---|
| `bootstrap.sh` | One run on a fresh Ubuntu 24.04: users, SSH by key only, firewall (22, 80, 443), Docker, wal-g, `/opt/pb`, timers. Safe to run again |
| `bin/pb` | Every server command (`pb help`): up, env, admin, deploy, rollback, migrate, backup, restore, health. Its parts are in `lib/` |
| `bin/pb-ssh-gate` | The only thing a deploy key may run: upload, deploy and roll back its own app |
| `businesses.conf` | The two copies of the app: `piggybank` and `staging` |
| `compose/{pg,biz,edge}` | Postgres, the app (blue and green, one at a time), Caddy. `compose/pg/sizes.conf`: limits by the server's memory |
| `pg/create-db.sql.tmpl` | Roles, rights and the database. `scripts/test-db.sh` builds the test database with the same file |
| `Dockerfile` | The app image around `next build`'s standalone server |
| `site.caddy`, `caddy/Caddyfile`, `pages.txt` | The site's address and rules, Caddy's own settings, the pages a deploy must see working |
| `ci/deploy-app.sh` | GitHub's half of a deploy |
| `systemd/` | Timers: health, crawler watch, nightly backup, uploaded files, database changes, weekly base copy, daily report |
| `backup/offsite-restore-test.sh` | Restores the newest copies from the bucket on another machine (GitHub, `restore-test`) |
| `tests/server.test.sh` | Runs all of it for real in Docker; CI does so on every change |
