# PiggyBank (piggybank.cards)

The marketing site, the Telegram-first lead flow and the team portal for the PiggyBank crypto card. A standalone
build: its own server, database, email account, staff sign-in and CI.

Start with `CLAUDE.md` (standing rules) and `docs/KNOWLEDGE_BASE.md` (what exists and what is next).

## Run it locally

```
npm ci
PB_PGURL=postgresql://postgres@127.0.0.1:55409/postgres PB_DB=pb_dev PB_SKIP_TESTS=1 bash scripts/test-db.sh   # a fresh database
cp .env.example .env.local        # set DATABASE_URL to the pb_server role on pb_dev, the three PB_ secrets,
                                  # PB_DEV_INSECURE_COOKIE=1 and PB_FAKE_INTEGRATIONS=1
DATABASE_URL=postgresql://postgres@127.0.0.1:55409/pb_dev node --experimental-strip-types scripts/bootstrap-owner.mjs owner@example.test "Owner"
npm run dev                       # http://localhost:3109
```

## Check everything

```
PB_PGURL=postgresql://postgres@127.0.0.1:55409/postgres bash scripts/check.sh
```

Text and copy checks, migration guard, email check, lint, types, unit tests, the database suite, the build, then
the smoke run (public pages, SEO audit, the quality gate, the Telegram flow, sign-in with TOTP, every portal page).

## Where things are

| Path | What |
|---|---|
| `db/migrations`, `db/tests` | Numbered migrations (never edited once on main) and the SQL tests |
| `src/app` | Public site `(site)`, `/staff`, `/admin`, `/sign-in`, API routes and webhooks |
| `src/features`, `src/server`, `src/integrations` | Page logic, server-only modules and actions, adapters (Telegram, mail) with fakes |
| `packages/kit` | The shared kit, vendored unchanged (`VENDORED_FROM` names the commit) |
| `emails` | Catalogue, brand theme, templates, the email check |
| `infra`, `.github/workflows/ci.yml` | Server files for one app, and the check and deploy workflow |
| `docs` | Knowledge base, hosting, releases, change records, handoff and owner steps |
