# PiggyBank build plan

Standalone build, lowest priority, started after every other project. Own server, database, CI, backups, email account and staff sign-in; nothing shared at runtime. Code is copied from the CarmaCars repo and from `@almash/kit` source.

Five releases. R1 is a deployable MVP: the existing marketing site moved onto the platform base with SEO, first-party analytics, lead capture around the Telegram call to action, email and an Admin portal. R2 is the cardholder portal. R2A ships the iOS and Android apps. R3 is the concierge discount service. R4 is white label and B2B licensing. R5 is the long tail.

| Release | Goal | Size |
|---|---|---|
| R1 | Own server and CI, marketing site port, Telegram-first leads, signals, email, SEO, Admin and staff portal with own TOTP sign-in | L |
| R2 | Cardholder portal on the issuer's API (account, card status, transactions, top-up instructions, support) | L (depends on the issuer API, OPEN_QUESTIONS 1) |
| R2A | iOS and Android apps (owner rule): the CarmaCars store app copied and branded PiggyBank, own developer account | M |
| R3 | Concierge discount service: offers, requests, crypto payment flow, iframe widget, business-admin portal | XL |
| R4 | White label and B2B licensing: per-licensee brand, white-label email, licensee API keys, licence invoices, super-admin | L |
| R5 | Long tail: games, rewards, languages, hiring pages if staff are hired, investor (off) | M |

## How to read this plan

- Every feature is named by its row in the Almash repo's `docs/spec/carmacars-inventory.md` as "Row name (section)". The full list at the end walks the whole inventory column for this business: every row not marked N is placed in a release, given to the hub or infra, or skipped with a reason.
- CarmaCars paths use the inventory's short forms, all inside the attached read-only CarmaCars repo: `mig` = `supabase/migrations/` (open the file whose name starts with the number), `f/` = `web/src/features/`, `s/` = `web/src/server/`, `sa/` = `web/src/server/actions/`, `i/` = `web/src/integrations/`, `l/` = `web/src/lib/`, `api/` = `web/src/app/api/`, `wf/` = `.github/workflows/`, `ch/` = `docs/changes/`. Email codes are rows of `emails/catalogue.json`.
- Port rule for every row: CLAUDE.md "Copy from CarmaCars first". Where the kit already has the piece (the note says so), use the kit and port only what is missing.
- Each release is one branch, one combined CI run, one deploy. A release is done when its acceptance list passes on the live site and `docs/KNOWLEDGE_BASE.md` and `docs/releases/` are updated.
- Sizes: S (under a day of agent work), M (1 to 2 days), L (3 to 5 days), XL (a week or more). Ported migrations are counted roughly.
- Kit code is vendored into `src/kit/` (see CLAUDE.md); when the kit lacks a piece, port it from CarmaCars into `src/lib/`.

## Inventory column

The inventory has no PiggyBank column (it is outside the Almash platform). The list at the end takes every generic (G) row and the adaptable (A) rows that fit a crypto card brand, and skips the shared-line, hub, card-processor and car rows with a reason. Hub and infra rows become standalone copies.

## Before R1: existing repo check and own infrastructure

1. List every page, form, bot link and integration of the existing Next.js marketing site (dark look with pink accents, Telegram bot as the main call to action) in `docs/KNOWLEDGE_BASE.md`. Keep the look by mapping it onto the kit's `tokens.css` variables; keep every URL (301 any that move).
2. Copy the Almash repo's `infra/` (bootstrap, compose `pg`, `biz`, `edge`, Caddy, systemd backup, WAL, files backup and health timers, `bin/almash` as `bin/pb`, `pg/create-db.sql.tmpl`) into this repo's `infra/`, cut to one app and one database (code `pb`). Copy the hub's sign-in (password, TOTP, sessions, recovery codes) for staff.
3. Vendor the kit modules listed in CLAUDE.md into `src/kit/`.


## Release 44 port (reference platform releases 43 and 44, 2026-11-13)

PiggyBank stays separate from the Almash backend: nothing here uses the hub, the shared line or central hiring.

| Piece | From | PiggyBank change | Status |
|---|---|---|---|
| AI auto-reply waits when a person replied (matched by person; a staff message in the live chat hands it over) | `2814`, r43 | Telegram out-of-hours reply and website chat AI wait 30 minutes after a staff reply on either channel | Done (R4 part 1, 0015) |
| Phone menu stays closable when long | `GroupNav.tsx`, `admin.css` | Menu button on phones, overlay, Esc closes | Done (R4 part 1) |
| Payment capture asks the processor first | `s/portal/payment.ts` | Kit `captureChecked` for card payments on the issuer's API | R2 (issuer API) |
| Calls in the browser, Sales own leads, hiring defaults, staff terms by country | `2790`, `2791`, `2820` | Not used: no shared line, no Sales role, no central hiring here | Not needed |
| Owner statements, rental history, availability, check-in lists, insurer documents, listing photos | r44 | None at PiggyBank | Not needed |

## R1: marketing site and Telegram-first leads (L)

- **Branded email theme** (CLAUDE.md, "Email branding"): every email in this business's own brand from the first send.

Features (inventory rows): One Next.js app, Website as Node server, Deploy pipeline, Owner-steps annotation (1); CI pipeline, Migration guard, Schema marker, Post-deploy live verification, Text and SEO copy checks (2); own backups, WAL, files backup, health probe, outage runbook (3, standalone copies); Foundation schema, Program settings, Audit, Events core, The door, Test accounts fenced (4); RLS, grants, CSP, rate limits, Turnstile, bot shield, cookie notice, consents, CASL unsubscribe, legal texts (5); Two-step sign-in (6) for staff on this app; Role matrix, Admin portal, One staff portal (7); UI kit, form guard, brand kit (8); Outbox, catalogue, templates, SES sender chain, bounces (9); Notes box and Texts inbox (10) as a Telegram inbox; First-party beacon, Live visitors, Visitor signals, Lead capture from every form, One Sales lead list, Claims, Unassigned alerts, Lead intent score (12); SEO foundation, sitemaps, IndexNow, Search Console, llms.txt, OG, redirects, SEO audits (13); Public pages set, Site facts (14); To do, Unanswered, Activity log, Bug reports (26); E2E, crawl, Lighthouse (28).

Telegram (new, no CarmaCars equivalent): `src/integrations/telegram` (interface, real, fake). Every "Open the bot" click is a tracked event; the bot's `/start` payload carries the visitor key so a bot start links to the visit and creates a lead; bot messages land in the staff inbox; staff replies go back through the bot. The webhook checks Telegram's secret token header and fails closed.

CarmaCars files to copy: `f/capture`, `s/capture.ts`, `f/sales-leads`, `f/visitors`, `f/alerts`, `f/unanswered`, `f/activity`, `f/bug-report`, `f/legal`, `web/src/components/{CookieBanner,FormGuard,InfoTip,JsonLd,Faq,AnswerBlock,Crumbs}.tsx`, `emails/{build,check,shots}.mjs`, `emails/src/*`, `web/scripts/verify-live.mjs`, `web/tests/lint/*`; from the Almash repo: `infra/*`, `hub/src/app/sign-in`, `hub/src/lib/auth`, `packages/kit/src/*` (vendored). Migrations (renumbered): `0013`, `0017`, `0060` visitors part, `0086`, `0090`, `0118`, `0235`, `0433`, `0440`, `0460`, `0462`, `0601`, `0950`, `1153`, `1506` rules, `2520`, `2560`, `2580`.

Emails: `staff_site_alert`, `staff_site_recovered`, `staff_job_failed`, a `lead_welcome` email (shape of `renter_request_received`) for visitors who leave an email instead of opening the bot.

Acceptance: 1. The site runs on its own server; nothing resolves or connects to any Almash host (config grep and network test). 2. Clicking the Telegram button and sending `/start` creates one lead linked to the visit; a staff reply from the inbox reaches the bot chat. 3. Staff sign-in needs password and TOTP; a suspended staff member loses access within one request. 4. SEO audit, Lighthouse at 375 px, copy-lint pass; the look matches the old site (screenshots at 375 and 1440). 5. Nightly backup and restore test run on the own server.

## R2: cardholder portal (L)

Features: Customer portal (7) as cardholder portal; Email + password sign-in, Password links, Magic links, Sessions, Security notice emails, Change own email, Self profile, After-sign-in routing (6); Status flows (4); Signed file links, View-as, In-window access, Forced acceptance of updated terms, Account deletion (5); Whole person, Person timeline, Auto leads, Request-failure follow-up (12); Email the customer from the portal (10); Reminders, staff digests (9); Data health (3).

Files: `f/portal`, `web/src/app/account/*`, `l/auth/*`, `s/auth-links.ts`, `s/after-sign-in.ts`, `s/self-profile.ts`, `s/view-as.ts`, `f/terms`, `sa/account-deletion.ts`, `f/messages`. Migrations: `0036`, `0045`, `0721`, `0742`, `0812`, `2411`, `2670`.

What changes: the card itself lives at the issuer: the portal calls the issuer's API server-side (adapter with a fake), shows balance, card status and transactions masked, freeze and unfreeze if the API allows; no ID documents are ever requested (non-KYC); cardholder sign-in by email magic link or Telegram login (OPEN_QUESTIONS 1 decides what the issuer offers).

Acceptance: 1. A cardholder signs in and sees only their own card data (DB and API tests with two test cardholders). 2. No card number, CVV or PIN is stored, logged or sent to the browser in full (test over responses and logs). 3. With the issuer API down, the portal shows the last good copy with its time.

## R2A: iOS and Android apps (M)

Owner decision 2026-11-13: every business gets real iOS and Android apps. Copy the CarmaCars store app source into this repo (standalone: no Almash package or account); do not write a new shell. Rows: Store app (Capacitor) (27) (added here; it was not in this pack's list), Native app links (6), the native part of Web push + native push (9).

Files: `apps/carmacars/` (whole folder: `capacitor.config.ts`, `www/`, `assets/`, `store/ios`, `store/android`, `scripts/{gen-assets,native-setup,check-app}.mjs`, `scripts/ios-project.rb`), `wf/apps.yml`, `docs/apps/{publish,store-listing}.md`, `web/src/lib/native/{bridge,shell,camera}.ts` with tests, `api/app-links/{apple,android}`, `l/push/fcm.ts`. Migrations: `0390_native_apps`, `0391`, `0300_push_notifications`, `0463_customer_push_topics`.

What changes for PiggyBank: `apps/piggybank/`, app name "PiggyBank", bundle and package id `cards.piggybank.app`; dark look with pink accents for icon, splash and status bar; universal links and app links for `piggybank.cards` (cardholder portal, concierge order, support); push topics: card status, transaction, top-up received, concierge order updates, support reply; biometric unlock for the cardholder portal; "Open the bot" deep-links to the Telegram app. Listing copy and screenshots written for PiggyBank and checked against the issuer agreement and Apple guidelines 3.1.5 and 5.1 before submission. Published under PiggyBank's own Apple and Google developer accounts (OPEN_QUESTIONS 6), never Almash's.

Acceptance: 1. `wf/apps.yml` builds signed iOS and Android artefacts in this repo's CI from `apps/piggybank`. 2. A portal link opens the app when installed and the site when not. 3. A test "top-up received" push reaches a test device and opens the portal. 4. Biometric unlock gates the cardholder portal. 5. Both store listings are submitted from PiggyBank's own accounts with PiggyBank copy; no Almash brand appears.

## R3: concierge discount service (XL)

Features: Catalogue listing and Item page (14) as concierge offers; Request to book, One offer per request, Offer expiry, Booking page (16) as concierge requests and orders; Tax rules (16); Pay links, Sign and pay on one page, Dev fake payments (17) as the crypto payment flow; Partner portal (7) as business-admin portal; Customer invoices (22); Referral partners (24); Live chat, Meta messaging (10) plus Telegram; AI auto-replies, LLM adapter, AI budget, AI chat answers (11); Reviews (15); Email campaigns, Promo codes, My discounts (15); Site search (8); Web push (9); Usage guard (3).

Crypto payment flow (new): an order shows a pay page with the amount in the chosen token and network, a unique amount or memo, and the receiving address from settings; a tick job watches confirmations through a block explorer API adapter (with a fake) and marks the order paid at the confirmations setting; under- and over-payments open a to-do; the payment ledger stores chain, token, transaction id and fiat value at receipt.

Iframe widget (new): `/widget/<licensee>` renders offers inside a partner page; `frame-ancestors` lists only that licensee's allowed origins (settings), so the site-wide `frame-ancestors none` stays for every other page; the widget never sets third-party cookies.

Files: `f/fleet`, `f/listing-page`, `f/booking`, `s/request.ts`, `f/offers`, `f/booking-page`, `/pay/[token]`, `s/paylink.ts`, `s/pay-token.ts`, `f/money`, `s/money-steps.ts`, `f/referral`, `s/referral/portal.ts`, `f/chat`, `s/chat.ts`, `f/auto-reply`, `i/llm/*`, `i/ai/*`, `f/reviews`, `f/marketing-emails`, `f/search`, `f/push`, `f/usage`. Migrations: `0016`, `0129`, `0164`, `0177`, `0260`, `0502`, `0741`, `1108`, `0370`, `2110`, `0080`, `0133`, `0146`, `2520`, `0161`, `0561`, `0300`.

Acceptance: 1. A cardholder requests a discounted service, a business admin answers with an offer, the cardholder pays in crypto on testnet (fake adapter in CI) and the order turns paid at the confirmations setting. 2. The widget renders inside an allowed origin and is refused (frame-ancestors) on any other. 3. A business admin sees only their own business's requests (DB test).

## R4: white label and B2B licensing (L)

Features: Channel partners (24) as licensees with API keys; API keys and OAuth server (6); Brand kit (8) per licensee; Email aliases and templates (9) per licensee (white-label sending domain per licensee in SES); Partner invoices, Kickbacks, Finance model, Company monthly statement, Expenses (22); super-admin over all licensees (Admin portal rows); Staff assistant (11); Risk-style flags (12) as abuse and fraud flags without KYC; Self-heal (3) own runbook; Audits, CPU trimming, Security audit (2, 3, 5); User guides (26).

Files: `f/channel`, `api/channel/v1/[...path]`, `f/api-access`, `sa/api-access.ts`, `api/oauth/*`, `f/brand`, `app/brand/email/[surface]`, `f/partner-invoices`, `f/finance-model`, `f/assistant`, `.github/self-heal/*`, `l/self-heal/decide.ts`, `f/guides`. Migrations: `0562`, `2304`, `0547`, `0420`, `1600` (checklist).

Acceptance: 1. Two test licensees each get their own logo, colours and sending domain; an email from licensee A can never be sent from licensee B's domain (SES policy test). 2. A licensee API key reads only its own offers and orders. 3. The monthly licence invoice is issued and payable by the crypto flow.

## R5: long tail (M)

Features: Discount games, Exit intent, Greeting by name, PWA (14); Rewards (15); Languages, Search terms x places, Page families (13); hiring rows (25) only if staff are hired for this brand; Investor rows (23) off by default; anything left in the list below.

Acceptance: each optional feature stays off (404, not in the sitemap) until its setting is on.

## Full row list by release

Generated from the inventory: every row for this business, its release, the CarmaCars files the row cites, and what changes here.

Rows covered: 772. R1 297, R2 100, R3 168, R4 96, R5 41, Skip 70.

### Rows in R1

| Inventory row (section) | Mark | CarmaCars files to open | What to build or change here |
|---|---|---|---|
| One Next.js app for site + every portal (1) | PiggyBank (no column): G | `web/src/app`, `web/README.md`, `docs/architecture.md` | One app, route groups `(site)`, `admin`, `staff`, `account`; keep the existing brand repo's pages and move them into the groups |
| Self-hosted Supabase on a VPS (1) | PiggyBank (no column): G | `infra/vps/` (`bootstrap.sh`, `cloud-init.yaml`, `supabase/docker-compose.yml`, `bin/`), mig `0194_self_hosted_usage_safeupdate` | Own server: copy `infra/compose/biz` and `infra/compose/pg` into this repo's `infra/` (not the Almash server) |
| VPS provisioning, copy and cutover (1) | PiggyBank (no column): G | `wf/vps-provision.yml`, `vps-copy.yml`, `vps-cutover.yml`, `infra/vps/CUTOVER.md`, `infra/vps/scripts/{copy,cutover,sequences.sql,filter-data.py}` | Own server bootstrap copied from almash `infra/bootstrap.sh` |
| VPS operations workflow (1) | PiggyBank (no column): G | `wf/vps-ops.yml`, `infra/vps/scripts/{backend.sh,make-env.sh,jwt-keys.mjs,auth-env.mjs}` | Copy `infra/bin/almash` as `infra/bin/pb` for one app |
| Website as Node server in Docker behind Caddy (1) | PiggyBank (no column): G | `infra/vps/web/{Dockerfile,site.caddy,docker-compose.yml}`, `web/scripts/vps-server.mjs`, `l/platform/{runtime,node-edge,cron-plan}.ts`, `docs/hosting/off-cloudflare.md` | `output: standalone`, `infra/docker/app.Dockerfile`, `infra/caddy/sites/biz.caddy.tmpl`; minute tick from `kit/platform` |
| Deploy pipeline (VPS) (1) | PiggyBank (no column): G | `wf/deploy-vps.yml`, `scripts/deploy/{vps.sh,web-vps.sh,web-vps-remote.sh,supabase.sh,sb.sh,email-templates-sql.mjs,auth-templates.mjs,vapid.sh,quo.mjs,fee-audit.sh,owner-steps.sh,lib.sh}` | Kit `ci/ci.yml` deploy job + copied `infra/ci/deploy-app.sh` pointed at the own server |
| Owner-steps annotation (1) | PiggyBank (no column): G | mig `0321_owner_steps`, `scripts/deploy/owner-steps.sh` | Port `owner-steps.sh` and the `owner_steps` table; lists SETUP.md steps still open |
| Worker/Node smoke and bundle budget (1) | PiggyBank (no column): G | `web/scripts/{worker-smoke,node-smoke,worker-size}.mjs`, `ch/10-22-worker-size.md` | Node smoke only (kit ci.yml step 7) |
| Cloudflare free tier in front (1) | PiggyBank (no column): G | `infra/cloudflare/email-forwarder/`, `i/turnstile`, `f/forms/Turnstile.tsx` | Proxied DNS, Turnstile widget; email forwarder Worker in a later release (inbound email row) |
| Integration adapters with fakes (1) | PiggyBank (no column): G | `i/README.md` and 17 adapters | Copy the `i/README.md` rule: interface, real, fake by dynamic import |
| Edge page cache + last-good copy (1) | PiggyBank (no column): G | `l/edge/{page-cache,global-store,warm,tag-cache-gen}.ts` | `kit/platform` `LastGood` + disk cache on Node only |
| Public read cache in the database (1) | PiggyBank (no column): G | mig `0533_public_read_cache`, `0534_public_read_cache_safeupdate` | Port `0533`/`0534` as one migration; drop on settings change |
| Minute/5-minute cron plan + jobs-due gate (1) | PiggyBank (no column): G | `l/platform/cron-plan.ts`, `l/edge/cron-gate.ts`, mig `0076_cpu_and_storage` | `kit/platform` `tick` and `due`; port `cron-plan.ts` job list idea |
| Token-gated job endpoints (1) | PiggyBank (no column): G | `api/jobs/*`, `s/job-auth.ts` | One `/api/tick` with shared secret calls jobs in-process; keep `s/job-auth.ts` for any manual job route |
| Encrypted secrets in the repo (1) | PiggyBank (no column): G | `scripts/secrets/sops-init.sh`, `docs/runbooks/sops-secrets.md`, `infra/vps/bin/secret` | Own `/opt/piggybank/env/web.env` and GitHub environment `production` |
| Setup and env documentation (1) | PiggyBank (no column): G | `docs/setup.md`, `docs/decisions/`, `infra/vps/web/web.env.example` | `docs/setup.md` + `.env.example` from SETUP.md |
| GeoIP and visitor place (1) | PiggyBank (no column): G | `l/platform/node-edge.ts` | Cloudflare visitor location headers (spec 9 Cloudflare row) |
| CI pipeline (2) | PiggyBank (no column): G | `wf/ci.yml`, `.github/ci-run.sh`, `scripts/test-merge.sh`, `docs/ci-minutes.md` | Copy kit `src/ci/ci.yml` and `seo-check.yml`; one combined run per release |
| CI minutes budget (2) | PiggyBank (no column): G | `docs/ci-minutes.md` | Copy `docs/ci-minutes.md` rules |
| Migration guard (2) | PiggyBank (no column): G | `scripts/check-migrations.mjs`, `docs/engineering-rules.md` | `npx almash-check-migrations` (kit), folder `db/migrations` |
| Generated DB types (2) | PiggyBank (no column): G | `web/scripts/gen-types.mjs`, `l/db/types.ts` | `npm run db:types` into `src/lib/db/types.ts` |
| Schema marker (2) | PiggyBank (no column): G | `l/schema-marker.ts`, `api/health` | `src/lib/schema-marker.ts` `SCHEMA_MARKER`; `x-almash-schema` header; `/api/health` via `kit/platform` |
| Release notes from change records (2) | PiggyBank (no column): G | `scripts/{gen-release-notes,check-release-notes,check-change-guides}.mjs`, `docs/runbooks/release.md`, `docs/releases/` | Copy the three scripts and `docs/runbooks/release.md` |
| Post-deploy live verification (2) | PiggyBank (no column): G | `web/scripts/verify-live.mjs`, `wf/verify.yml` | Port `verify-live.mjs` with this site's key pages |
| Engineering rules with checks (2) | PiggyBank (no column): G | `docs/engineering-rules.md`, `web/eslint.config.mjs` | Copy `docs/engineering-rules.md` and the eslint rules |
| Text/copy checks (2) | PiggyBank (no column): G | `scripts/check-text.sh`, `web/tests/lint/copylint.mjs` | `npx almash-check-text` + port `copylint.mjs` page list |
| SEO copy check (2) | PiggyBank (no column): G | `scripts/check-seo-copy.mjs`, `web/tests/lint/seo-audit.mjs` | `npx almash-seo-audit` + port `check-seo-copy.mjs` banned phrases |
| Blueprint + traceability (2) | PiggyBank (no column): G | `docs/blueprint/00..15, 99-traceability.md` | `docs/blueprint/` one file per area, kept short |
| Release checks migrations (2) | PiggyBank (no column): G | mig `0128_release_4_checks`, `2140_wave1_integration_fixes`, `2160_wave2_integration_fixes`, `2360_r38_release_fixes`, `2426_r40_policies_audit_grants` | Every release ends with a checks migration when the run found fixes |
| Engineering prototypes (2) | PiggyBank (no column): G | `prototype/`, `seo/` (DESIGN.md, PHOTOS.md, batches) | Static prototype of home and one item page before build |
| Encrypted nightly backup + restore test (3) | PiggyBank (no column): G | `wf/backup.yml`, `scripts/backup/{backup,restore-test,prune-reports,keep}.sh`, `docs/backups.md` | Copy `infra/systemd/almash-backup.*` and `infra/backup` for one database |
| WAL archiving + point-in-time restore test (3) | PiggyBank (no column): G | `wf/vps-backup.yml`, `infra/vps/bin/{walg,walg-base,wal-push,wal-archive,walg-restore-test,backup-configure}`, `infra/vps/systemd/*`, `ch/10-30-backup-wal-size.md` | Copy wal-g timers |
| Storage (files) backup (3) | PiggyBank (no column): G | `infra/vps/bin/storage-backup`, `systemd/carmacars-storage-backup.*`, `infra/vps/scripts/backup-retention.sh` | Copy `almash-files-backup.*` |
| VPS health probe (3) | PiggyBank (no column): G | `wf/vps-health.yml`, `infra/vps/health/`, `infra/vps/bin/health-local` | Copy `almash-health.timer` + free outside uptime monitor |
| In-database site health + uptime (3) | PiggyBank (no column): G | mig `0062_calendar_sync_recovery_uptime`, `0075_site_health_quiet`, `0104_audit3_fixes`; emails `staff_site_alert`, `staff_site_recovered`, `staff_job_failed` | Port job failure tracking and the `staff_job_failed`, `staff_site_alert`, `staff_site_recovered` emails |
| Scheduled jobs framework (3) | PiggyBank (no column): G | mig `0001_foundation`, `0015_scheduled_jobs`, `0024_gap_fixes` | `app.job_runs` + tick; pg_cron only for pure SQL jobs |
| Outbox stale guard (3) | PiggyBank (no column): G | mig `0601_outbox_stale`, `scripts/deploy/outbox-stale.sh` | Port `0601` rule into the outbox |
| Client error capture (3) | PiggyBank (no column): G | `l/client-error/`, `l/chunk-guard.ts`, `api/client-error`, mig `0433_client_errors` | Port `l/client-error/`, `l/chunk-guard.ts`, `api/client-error`, `0433` |
| Load guards (busy DB) (3) | PiggyBank (no column): G | mig `0106_gentle_imports`, `0111_anon_timeout_5s`, `0099_wrappers_evaluate_once`, `l/import-pace.ts`, `ch/10-22-stay-up-when-busy.md`, `ch/11-06-r27b-load-guard.md` | Port `0111_anon_timeout_5s` and `0099` wrapper rule; import pacing when imports exist |
| Outage runbook (3) | PiggyBank (no column): G | `docs/runbook-outage.md` | Copy almash `docs/runbooks/` adapted to one app |
| Database holds the rules (4) | PiggyBank (no column): G | `docs/architecture.md`, `docs/data-model.md` | Rules as SQL functions; UI mirrors |
| Foundation schema (4) | PiggyBank (no column): G | mig `0001_foundation` | Kit `platform.sql.tmpl` first, then port the users/settings/documents parts of `0001_foundation` that kit lacks |
| Program settings (no constants) (4) | PiggyBank (no column): G | mig `0001_foundation`, `0014_reference_data`, `/admin/settings/[section]` | `app.setting` table + Admin > Settings sections |
| Reference data seed (4) | PiggyBank (no column): A | mig `0014_reference_data`, `supabase/seed/` | Seed this business's settings and price list |
| Audit every change (4) | PiggyBank (no column): G | mig `0013_audit`, `/admin/audit` | Kit `app.audit_log` + port `0013_audit` triggers and `/admin/audit` |
| Events core (`emit_event`) (4) | PiggyBank (no column): G | mig `0017_events_core` | Port `0017_events_core` (`app.emit_event`) |
| The door (single DB access seam) (4) | PiggyBank (no column): G | `l/db/repo.ts`, `s/door.ts`, mig `0825_r34p_door`, `1309_r35a_door` | Kit `door.sql.tmpl` + `kit/db` `createDoor` |
| Friendly refusals (4) | PiggyBank (no column): G | `l/db/{friendly,refusal}.ts` | `kit/db` friendly + refusal |
| Safe updates (4) | PiggyBank (no column): G | mig `0194_self_hosted_usage_safeupdate`, `2254_safeupdate_where` | `pg_safeupdate` if the server allows it (spec extensions list); else a DB test bans unguarded UPDATE/DELETE in functions |
| FK indexes everywhere (4) | PiggyBank (no column): G | mig `2252_r36b_fk_indexes`, `2160_wave2_integration_fixes`, `supabase/tests/99_r35sec_security.sql` | Port the FK index test from `99_r35sec_security.sql` |
| DB test suite (4) | PiggyBank (no column): G | `scripts/test.sh`, `supabase/tests/`, `supabase/tests/shim` | `db/tests/*.sql` with kit `test-helpers.sql`; minimum `01_rls`, `02_security`, `03_internal_api` |
| Local stack (4) | PiggyBank (no column): G | `web/scripts/local-db.sh`, `l/db/local.ts`, `l/auth/local.ts`, `api/rpc/[fn]`, `i/storage/local.ts` | Throwaway Postgres via `scripts/test-db.sh` pattern (hub); fake hub for SSO |
| Seed and fixtures (4) | PiggyBank (no column): G | `web/scripts/seed.mjs`, `web/tests/fixtures/` | `example.test` people only |
| Test accounts fenced (4) | PiggyBank (no column): G | mig `0343_test_accounts_never_credited`, `0440_test_accounts_fenced`, `1831_r35g_test_bookings` | Port `0440_test_accounts_fenced` |
| Person roles (4) | PiggyBank (no column): A | mig `0470_person_roles` | Port `0470_person_roles` with this business's kinds |
| Newest-first ordering (4) | PiggyBank (no column): G | mig `2580_r41_newest_first`, `l/sort.ts`, `f/list-filters` | `kit/sort` |
| Live version number (4) | PiggyBank (no column): G | mig `2522_r41_live_updates`, `f/live`, `l/poll/poll.ts` | `kit/live` + `app.live_topic` |
| RLS on every table (5) | PiggyBank (no column): G | mig `0012_security`, `1600_r35sec_hardening`, `supabase/tests/04_rls.sql`, `99_r35sec_security.sql`, `docs/permissions.md` | Kit rule + port `04_rls.sql` and `99_r35sec_security.sql` |
| Function grants fixed in a test (5) | PiggyBank (no column): G | `99_r35sec_security.sql`, mig `2426_r40_policies_audit_grants` | SECURITY DEFINER, fixed search_path, execute granted to `service_role` only; callable list pinned by test |
| Suspension kills access at once (5) | PiggyBank (no column): G | `docs/permissions.md` | Own staff table; suspension ends sessions at once |
| Admin access by allow-listed address (5) | PiggyBank (no column): G | mig `0054_admin_access_samples_applications`, `0882_r35t_admin_only` | Own staff sign-in (copy hub `sign-in` + TOTP pattern), admin by allow-list |
| Cross-site write guard (5) | PiggyBank (no column): G | `l/security/request-guard.ts` | `kit/security` `requestGuard` |
| Nonce CSP + security headers (5) | PiggyBank (no column): G | `l/security/csp.ts`, `web/custom-worker.ts` | `kit/security` `securityHeaders` |
| Webhook signature checks (5) | PiggyBank (no column): G | `s/stripe-events.ts`, `i/payments/signature.ts`, `l/ses-sns.ts`, `api/webhooks/*` | `kit/security/webhook.ts`; SES SNS in R1, Stripe in R2 |
| Upload hardening (5) | PiggyBank (no column): G | `l/file-sniff.ts`, `f/uploads` | `kit/security` upload + file-sniff |
| Rate limits (5) | PiggyBank (no column): G | mig `0012_security`, `2670_r42_request_failures` | `kit/security` `rateCheck` over `app.rate_check` on every visitor write |
| Bot shield + scraper guard + crawl scope (5) | PiggyBank (no column): G | `l/edge/{bot-shield,scraper-guard,crawl-scope}.ts`, mig `0324_crawler_guard_greeting`, `ch/10-30-bot-traffic.md`, `ch/11-03-crawl-scope.md` | `kit/security` `botShield` + `crawlScope` |
| Turnstile on forms (5) | PiggyBank (no column): G | `f/forms/Turnstile.tsx`, `i/turnstile` | `kit/security/turnstile.ts` + port `f/forms/Turnstile.tsx` |
| Secrets server-side + vault (5) | PiggyBank (no column): G | `l/env.ts`, `l/public-env.ts`, `s/crypto.ts` | `server-only`; port `l/env.ts`, `l/public-env.ts` |
| No personal data in logs/URLs (5) | PiggyBank (no column): G | `docs/engineering-rules.md` | `maskPersonal`; console lint |
| Cookie notice and consent record (5) | PiggyBank (no column): G | `web/src/components/CookieBanner.tsx`, test `52_cookie_notice_site_health.sql` | Port `web/src/components/CookieBanner.tsx` + consent record |
| Consents ("saved as you type") (5) | PiggyBank (no column): G | mig `0004_renters`, `0094_release_3` | Port consent records from `0004_renters`/`0094_release_3`; per business only |
| Legal texts managed in DB (5) | PiggyBank (no column): A | mig `0051_legal_texts_fixes`, `0053_legal_review`, `2560_r41_privacy_marketing`, `f/legal`, `docs/source/website_terms_policies.md`, `/terms`, `/privacy` | Port `f/legal`, `/terms`, `/privacy`; this business's wording from `docs/source/website_terms_policies.md` as a starting draft for the lawyer |
| CASL implied consent + one-click unsubscribe (5) | PiggyBank (no column): G | mig `2520_r41_marketing_everyone`, `2560_r41_privacy_marketing`, `api/unsubscribe`, `/unsubscribe`, `sa/unsubscribe.ts` | Port `2520`, `2560`, `api/unsubscribe`, `/unsubscribe`, `sa/unsubscribe.ts`; consent for this business only |
| Visit summaries retention (5) | PiggyBank (no column): G | mig `0118_visitor_history`, `0121_retention_auto_services` | 13 months, port `0118`/`0121` rule |
| Magic links (6) | PiggyBank (no column): G | email `account_sign_in_link`, `app/continue`, mig `0090_contact_capture` | "Continue your request" link (`app/continue`, `0090`) so a visitor finishes a request without an account |
| Two-step sign-in (TOTP) (6) | PiggyBank (no column): G | `/two-step`, `/two-step/setup`, `l/auth/totp.ts`, `ch/10-21-passwords-cookies-health.md` | Own staff sign-in with TOTP (copy `hub/src/app/sign-in`, `kit/auth/totp.ts`); no hub SSO |
| Role matrix (7) | PiggyBank (no column): A | `docs/permissions.md`, mig `0012_security`, `0197_staff_portal`, `0970_r35z_roles_alerts` | Hub roles mapped to this business's roles in `/meta` |
| Admin portal (7) | PiggyBank (no column): A | `web/src/app/admin/*` (~140 pages), `f/admin`, mig `0030_admin_portal`, `0157_admin_portal_design`, `0500_consolidation`, `ch/11-05-fewer-pages.md` | Today, Leads, Requests, Settings first; other areas arrive with their release |
| One staff portal, role-based pages (7) | PiggyBank (no column): G | `web/src/app/staff/*` (~110 pages), `f/staff`, `f/shared-pages`, mig `0197_staff_portal`, `0500_consolidation`, `0620_staff_listing_link` | `/staff` with menu by function; every Admin upgrade mirrored to each relevant staff role |
| Portal switcher (7) | PiggyBank (no column): G | `app/staff/switch`, `/choose-portal`, `f/access` | Staff switch functions; customers with two roles choose a portal |
| No-access and read-only pages (7) | PiggyBank (no column): G | `/admin/no-access`, `/staff/no-access`, `/investor/no-access`, `/owner/not-an-owner`, `/read-only` | Port the refusal pages |
| Portal design revamps (7) | PiggyBank (no column): G | `ch/11-06-portals-revamp.md`, `ch/11-07-simple-portals.md`, mig `0600_r31_simple_guides` | Card language and simple filter bar from the start |
| Shared UI kit + tokens (8) | PiggyBank (no column): G | `web/src/styles/{ui-kit,tokens}.css`, `web/src/components/ui/`, `docs/style-guide.md`, `/admin/style-guide` | `@almash/kit/ui` tokens.css + ui-kit.css; brand only by CSS variables |
| Portal UI parts (8) | PiggyBank (no column): G | `web/src/components/portal-ui/` | Port `web/src/components/portal-ui/` parts not in the kit |
| App shell and nav (8) | PiggyBank (no column): G | `f/app-shell`, `f/portal-nav`, `s/app-shell.ts` | `kit/ui` shell + port `f/portal-nav` |
| Form guard (8) | PiggyBank (no column): G | `web/src/components/FormGuard.tsx`, `l/forms/`, `ch/11-12-r40-forms.md` | `kit/forms` + port `web/src/components/FormGuard.tsx` |
| Date/range pickers, quick ranges, clock (8) | PiggyBank (no column): G | `web/src/components/{DateInput,DateRangePicker,QuickRange}.tsx`, `l/{date-input,dates,clock}.ts`, mig `0189_interview_slots_dst`, `0282_text_quiet_end_clock` | Port `DateInput`, `DateRangePicker`, `QuickRange`; `kit/time` |
| Info tips (8) | PiggyBank (no column): G | `web/src/components/InfoTip.tsx`, `f/info`, `ch/11-01-info-tips.md` | Port `InfoTip.tsx`, `f/info` |
| Motion and toasts (8) | PiggyBank (no column): G | `l/motion.ts`, `f/motion`, `l/toast.ts`, `web/src/components/Skeleton.tsx`, `l/wait-words.ts`, mig `1055_r35s2_alert_pulse` | `kit/ui` toast + wait words; port `l/motion.ts`, `Skeleton.tsx` |
| Accessibility (8) | PiggyBank (no column): G | `docs/style-guide.md`, `web/tests/e2e` | axe at 375 and 1440 in e2e |
| Phone-first rule + overflow tool (8) | PiggyBank (no column): G | `web/tests/tools/overflow.mjs` | Port `web/tests/tools/overflow.mjs` |
| Admin keeps scroll (8) | PiggyBank (no column): G | `ch/10-31-admin-keeps-scroll.md`, `l/nav/same-page.ts` | Port `l/nav/same-page.ts` |
| Brand kit (8) | PiggyBank (no column): A | `f/brand`, `app/brand/email/[surface]`, `web/scripts/{gen-app-icons,og-image,og-pages}.mjs` | Port `f/brand`, `og-image.mjs`, `gen-app-icons.mjs` with this brand's logo |
| Outbox pattern (9) | PiggyBank (no column): G | `supabase/functions/send-outbox`, mig `0018_notifications`, `0023_notification_wiring`, `0670_instant_notifications`, `0827_r34p_notify_speed`, `l/edge/notify-kick.ts` | `kit/email` outbox; instant kick for urgent rows |
| Notification catalogue (9) | PiggyBank (no column): A | `emails/catalogue.json`, mig `0018_notifications`, `0026_reply_to_alignment` | New `emails/catalogue.json` for this business, rows ported from CarmaCars keys listed per release |
| Hand-built email templates (9) | PiggyBank (no column): A | `emails/{build,check,shots}.mjs`, `emails/src/*`, `web/tests/lint/emails-db.mjs` | Port `emails/build.mjs`, `check.mjs`, `shots.mjs`, `emails/src/*` components and layout |
| Email providers + sender chain (9) | PiggyBank (no column): G | `l/{email-ses,email-mail,email-combine}.ts`, `s/email-send.ts`, `i/email`, `docs/email-providers.md`, mig `0222_cloudflare_email`, `0531_email_provider_budgets`, `1750_r35_email_cloudflare_first`, `2570_r41_ses`, `2600_r41_email_route` | `kit/email` SES first, Resend fallback for transactional Order since `2600`: Amazon SES first, then Resend's free plan; Cloudflare sending is off by default; marketing uses Resend only. |
| Daily email cap + capacity (9) | PiggyBank (no column): G | mig `0043_email_cap`, `0530_hotfix_load_email_alerts`, `0900_r35v_fewer_repeats`, `1501_r35c_email_capacity` | Per-business cap setting (`0043`, `1501`) |
| Bounces and complaints (9) | PiggyBank (no column): G | `api/ses/events`, `l/ses-sns.ts`, mig `2630_r42_ses_events` | `/api/webhooks/ses` with `kit/email` `verifySns` |
| Email status tracking (9) | PiggyBank (no column): G | `api/email-status`, `api/email/send` | Status per outbox row on the record |
| Email aliases and reply-to desks (9) | PiggyBank (no column): A | `docs/email-aliases.md`, mig `0026_reply_to_alignment` | Per-brand desks (hello@, bookings@, billing@, privacy@) on this domain |
| Dedupe: one message per moment (9) | PiggyBank (no column): G | mig `0270_no_double_texts`, `0535_r27b_texts_emails`, `0900_r35v_fewer_repeats` | Port `0270`, `0900` rules |
| Plain staff emails (9) | PiggyBank (no column): G | `ch/11-06-plain-staff-emails.md`, mig `0584_owner_debit_amounts` | Staff copies in plain text |
| In-app alerts bell (9) | PiggyBank (no column): G | `f/alerts`, `s/alerts.ts`, `api/alerts/{latest,snooze}`, mig `0460_lead_alerts`, `0462_staff_alert_rules`, `0464_r27_alert_wiring`, `0465_staff_alerts_wired`, `docs/alerts/matrix.md`, `/admin/alerts`, `/staff/alerts` | Kit `alerts.sql.tmpl` + port `f/alerts` UI, `0460`, `0462` |
| Notes box (renter notes) (10) | PiggyBank (no column): G | `f/caller/RenterNotes.tsx`, mig `0800_r34n_caller_popup`, `2320_r37_cs_lead_hold`, `0850_r35r_activity_log` | Customer notes on the person page (from Telegram, email, chat), append-only |
| Texts inbox (Texts and calls) (10) | PiggyBank (no column): G | `f/phone/{PhoneInbox,InboxTabs,PhoneTimeline}.tsx`, `/admin/messages`, `/staff/messages`, mig `0085`, `0500_consolidation` | Telegram inbox instead: bot messages land in one staff inbox (new Telegram adapter) |
| Number masking for Sales (10) | PiggyBank (no column): G | mig `0970_r35z_roles_alerts` | Mask emails and handles on Sales reads |
| First-party beacon (12) | PiggyBank (no column): G | `l/track/{emit,shared}.ts`, `api/t`, mig `0060`, `0086`, `0103_live_visitors_heartbeat` | `kit/track` emit + `/api/track`; port `l/track/{emit,shared}.ts` events list |
| Live visitors (12) | PiggyBank (no column): G | `f/visitors`, `/admin/visitors`, `/staff/visitors`, `/admin/live`, mig `0060`, `0103`, `0190` | Port `f/visitors`, `/admin/visitors`, `/staff/visitors` |
| Visitor signals (29 rules) (12) | PiggyBank (no column): A | mig `0086_live_visitor_signals`, `/admin/live/signals` | Kit `signals.sql.tmpl` + port `0086` rule table with this business's rules |
| Booking likelihood score (12) | PiggyBank (no column): A | mig `0086`, `0460` | Port `0086` score with this business's weights |
| Signal alerts on their own (12) | PiggyBank (no column): G | mig `0814_r34o_signal_alerts` | Port `0814` |
| Visitor history (12) | PiggyBank (no column): G | `/admin/live/history`, mig `0118`, `0121` | Port `/admin/live/history`, `0118` |
| Lead capture from every form (12) | PiggyBank (no column): G | `f/capture`, `s/capture.ts`, `api/capture`, mig `0090`, `0344` | Port `f/capture`, `s/capture.ts`, `api/capture`, `0090`, `0344`; kit `cleanLead` |
| One Sales lead list (12) | PiggyBank (no column): G | `f/sales-leads`, `/admin/sales-leads`, `/staff/sales-leads`, mig `0950` | Port `f/sales-leads`, `/admin/sales-leads`, `/staff/sales-leads`, `0950` |
| Claims with timers (12) | PiggyBank (no column): G | mig `0950`, `0177` | Port `0950`, `0177` |
| Open pool (no auto-assign) (12) | PiggyBank (no column): G | mig `1152`, `2428` | Port `1152`, `2428` |
| Unassigned lead alerts (12) | PiggyBank (no column): G | mig `1153` | Port `1153_r35g_unassigned_lead_alerts` |
| Outcomes + attribution (12) | PiggyBank (no column): G | mig `0950`, `0057` | Port `0950` outcomes; won when an order follows within 60 days |
| Lead intent score (12) | PiggyBank (no column): A | mig `1506`, `1703`, `f/intent` | Rules only in R1 (`1506`), AI reading in R3 |
| Lead alerts (12) | PiggyBank (no column): G | mig `0460`, `0461` | Port `0460`, `0461` |
| Sales tracking + first reply target (12) | PiggyBank (no column): G | mig `0057`, `0177`, `0184`, `api/staff/request-claim` | 5-minute first reply target, port `0057`, `0177` |
| SEO foundation (13) | PiggyBank (no column): G | `f/seo`, `web/src/components/{JsonLd,Faq,AnswerBlock,Crumbs}.tsx`, mig `0061_seo`, `docs/blueprint/14-seo.md` | `kit/seo` (`pageMeta`, JSON-LD, robots, sitemap, og, llms); port `Faq`, `AnswerBlock`, `Crumbs` components |
| Per-item search copy (13) | PiggyBank (no column): A | mig `0061`, `0073`, `0074`, `0082` | Port `0061` per-item title/description builder |
| Sitemaps at scale (13) | PiggyBank (no column): G | `app/sitemap*.xml`, `app/sitemap-*/*`, `app/sitemap-files/*`, mig `0107`, `0109`, `0110`, `0119`, `0124` | `kit/seo` sitemap; port precomputed files when page count passes 5,000 |
| IndexNow + crawl speed (13) | PiggyBank (no column): G | mig `0124`, `0220`, `1101` | Port `0124`, `0220`, `1101` |
| Search Console API (13) | PiggyBank (no column): G | `s/gsc/google.ts`, `api/google/search-console/*`, `api/jobs/gsc`, `web/scripts/gsc*.mjs`, `wf/gsc.yml`, `f/seo/{gsc-sync,actions-model,ActionsView}.ts*`, mig `1860`, `1103`, `2640`, email `staff_seo_digest` | Kit `gsc.sql.tmpl` + `seo/gsc-sync.ts` in the tick; port `ActionsView` for Admin |
| Index coverage tracking (13) | PiggyBank (no column): G | mig `0564`, `1103` | Port `0564`, `1103` |
| SEO admin page (13) | PiggyBank (no column): G | `/admin/marketing/seo`, `/staff/marketing/seo`, `sa/seo.ts` | Port `/admin/marketing/seo`, `/staff/marketing/seo`, `sa/seo.ts` |
| OG images (13) | PiggyBank (no column): G | `web/scripts/{og-image,og-pages}.mjs` | `kit/seo` `ogHandler` |
| llms.txt for AI search (13) | PiggyBank (no column): G | `app/llms.txt`, `app/llms-full.txt`, `ch/10-23-ai-search.md` | `kit/seo` `llmsTxt`, `llmsFull` |
| Redirects (13) | PiggyBank (no column): G | `/rent/[hub]`, `l/redirects.test.ts` | Map the old site's URLs to the new ones with 301s; port `l/redirects.test.ts` |
| SEO audits (13) | PiggyBank (no column): G | `web/tests/lint/{seo-audit,linkcheck}.mjs`, `scripts/check-seo-copy.mjs` | `almash-seo-audit` + port `linkcheck.mjs` |
| Public pages set (14) | PiggyBank (no column): A | `web/src/app/{about,how-it-works,faq,contact,requirements,cancellation-policy,...}`, `f/home`, mig `0027_web_app`, `0563_hero_fleet` | Home, about, how it works, FAQ, contact, terms, privacy, careers link to the hub careers site |
| Site facts (14) | PiggyBank (no column): G | mig `0027` (`public.site_facts`) | Port `public.site_facts` from `0027` |
| My request page (14) | PiggyBank (no column): A | `/my-request`, `/book/sent/[number]` | Port `/my-request`, `/book/sent/[number]` |
| "How did you hear about us?" (15) | PiggyBank (no column): G | mig `0410`, `/admin/marketing/report` | Source captured on every request (`0410`) |
| Legal texts for lawyer (18) | PiggyBank (no column): G | mig `0051`, `0053` | Port `0051`, `0053` collection page |
| Staff list and per-person pages (25) | PiggyBank (no column): G | `/admin/staff`, `/admin/staff/[id]/sales` | Own staff page |
| To do (tasks) (26) | PiggyBank (no column): G | `/admin/tasks`, `/staff/tasks/[id]`, mig `0020`, `0235`, `0320`, `0325` | Kit `alerts.sql.tmpl` `app.todo` + port `0020`, `0235` (close themselves), `0320`, `0325` |
| Unanswered (26) | PiggyBank (no column): G | `f/unanswered`, `/admin/unanswered`, mig `1061`, `2321` | Port `f/unanswered`, `1061`, `2321` |
| Activity log (26) | PiggyBank (no column): G | `f/activity`, `api/staff/activity`, mig `0850` | Kit `app.activity` + port `f/activity`, `0850` |
| Admin logs (26) | PiggyBank (no column): G | `/admin/logs` | Port `/admin/logs` |
| Bug reports (26) | PiggyBank (no column): G | `f/bug-report`, `api/bug-report`, `/admin/bug-reports`, `/staff/bug-reports`, mig `2340` | Port `f/bug-report`, `api/bug-report`, `2340` |
| Admin overview (26) | PiggyBank (no column): A | `/admin/overview` | Port `/admin/overview` with this business's figures |
| New-request pulse (26) | PiggyBank (no column): G | mig `1055` | Port `1055` |
| E2E (Playwright) (28) | PiggyBank (no column): G | `web/tests/e2e/`, `web/playwright.config.ts` | Playwright at 375 and 1440 with axe; staff SSO against the kit fake hub |
| Crawl as every role (28) | PiggyBank (no column): G | `web/tests/lint/{crawl,crawl-roles}.mjs` | Port `crawl-roles.mjs` (kit `lint/crawl.mjs`) |
| Unit tests (Vitest) (28) | PiggyBank (no column): G | `**/*.test.ts` | `node --test` or Vitest next to code |
| Lighthouse (28) | PiggyBank (no column): G | `web/tests/lint/lighthouse.mjs` | Port `lighthouse.mjs` |
| Link check, SEO audit, copy lint, email DB check (28) | PiggyBank (no column): G | `web/tests/lint/*` | Kit lint + port `emails-db.mjs` |
| Screenshot + overflow tools (28) | PiggyBank (no column): G | `web/tests/tools/{shots,overflow}.mjs` | Port `web/tests/tools/{shots,overflow}.mjs` |
| Flaky = failure, no focused tests (28) | PiggyBank (no column): G | `docs/engineering-rules.md` | Policy |
| Test data rules (28) | PiggyBank (no column): G | `web/tests/fixtures/` | `example.test` only |
| VPS health (5 min) (29) | PiggyBank (no column): G | `wf/vps-health.yml`, `infra/vps/health/` | Own server timer |
| In-DB site check + job failure email (29) | PiggyBank (no column): G | mig `0062`, `0075`, `0104` | With in-database site health |
| Tasks close themselves (29) | PiggyBank (no column): G | mig `0235` | With To do |
| Outbox stale + backlog release (29) | PiggyBank (no column): G | mig `0601`, `0530`, `0583` | With the outbox |
| Client errors (29) | PiggyBank (no column): G | mig `0433`, `l/chunk-guard.ts` | With client error capture |
| Email provider fallback (29) | PiggyBank (no column): G | mig `2570`, `2600` | `kit/email` chain |
| SES suppression (29) | PiggyBank (no column): G | mig `2630` | `kit/email` suppression |
| Deploy self-check (29) | PiggyBank (no column): G | `web/scripts/verify-live.mjs`, `wf/worker-rollback.yml` | `verify-live.mjs` + rollback |
| Backups restore-tested (29) | PiggyBank (no column): G | `wf/backup.yml`, `wf/vps-backup.yml` | Own timers |
| Build without database timeouts, schema marker (1) | PiggyBank (no column): G | mig `0063`, `web/src/lib/db/postgrest.ts` | Take as is; rename CarmaCars nouns. |
| Edge copy of public pages (rules) (1) | PiggyBank (no column): G | mig `0076` (`public.server_jobs_due()`), `web/src/lib/edge/*`, `wrangler.jsonc` | Take as is; rename CarmaCars nouns. |
| Listing row cache and post-deploy warming (1) | PiggyBank (no column): G | mig `0102` | Take as is; rename CarmaCars nouns. |
| Stale-on-error serving and fail-fast reads (1) | PiggyBank (no column): G | mig `0106`, `web/src/lib/import-pace.ts`, `web/src/lib/db/postgrest.ts` | Take as is; rename CarmaCars nouns. |
| Worker size guard (1) | PiggyBank (no column): G | `web/scripts/worker-size.mjs`, `.github/workflows/ci.yml` | Take as is; rename CarmaCars nouns. |
| Kept assets across deploys (1) | PiggyBank (no column): G | `scripts/deploy/keep-assets.mjs`, `l/chunk-guard.ts`, `tests/e2e/calendar-widths.spec.ts` | Take as is; rename CarmaCars nouns. |
| Site self-check report (2) | PiggyBank (no column): G | mig `2400_r39_showroom_photos`, `web/scripts/verify-live.mjs`, `web/scripts/selfqa-checks.mjs` | Take as is; rename CarmaCars nouns. |
| CI on a public repository (2) | PiggyBank (no column): G | `.github/workflows/ci.yml`, `docs/ci-minutes.md`, `web/scripts/verify-live.mjs` | Take as is; rename CarmaCars nouns. |
| Guide-per-change CI rule (2) | PiggyBank (no column): G | `scripts/check-change-guides.mjs` | Take as is; rename CarmaCars nouns. |
| Friendly database errors (2) | PiggyBank (no column): G | `web/src/server/door.ts`, `friendly.ts`, `friendly.test.ts` | Take as is; rename CarmaCars nouns. |
| Deploy resolves owner steps and secrets (2) | PiggyBank (no column): G | mig `0321`, `0322`, `scripts/deploy/{supabase.sh,vapid.sh,email-binding.sh,owner-steps.sh}`, `l/deploy-scripts.test.ts`, suite `99_owner_todo_usage_noise.sql` | Take as is; rename CarmaCars nouns. |
| Uptime check settings (3) | PiggyBank (no column): G | mig `0062_calendar_sync_recovery_uptime` and `0063` (settings `uptime_enabled`, `uptime_interval_minutes`, `uptime_fail_threshold`, `uptime_page_alert_minutes`, `uptime_email_alert_minutes`, `uptime_stripe_alert_minutes`, `uptime_max_alert_emails`, `uptime_alert_cooldown_minutes`, `uptime_quiet_from_hour`, `uptime_quiet_until_hour`, `uptime_quiet_outage_minutes`, `uptime_backup_max_hours`, `uptime_keep_days`) | Take as is; rename CarmaCars nouns. |
| Housekeeping jobs (0024) (3) | PiggyBank (no column): G | mig `0024_gap_fixes` (`app.job_slot`, `app.job_rate_limit_purge`, `app.job_form_drafts_purge`, `app.job_lapse_extensions`, `app.job_listing_sweep`, `app.job_publish_listings`, `app.schedule_listing_publish`), cron `carmacars-*` (20 jobs where pg_cron exists) | Take as is; rename CarmaCars nouns. |
| Site check mechanics and alert rules (3) | PiggyBank (no column): G | mig `0062`, `api/health` | Take as is; rename CarmaCars nouns. |
| Worker failures report and report pruning (3) | PiggyBank (no column): G | `web/scripts/cf-errors.mjs`, `scripts/backup/prune-reports.sh`, mig `0076` | Take as is; rename CarmaCars nouns. |
| Site-check hardening, Workers AI guard, import caps (3) | PiggyBank (no column): G | mig `0104`, `0097` | Take as is; rename CarmaCars nouns. |
| Nightly backup retention (3) | PiggyBank (no column): G | `wf/vps-backup.yml`, `infra/vps/scripts/backup-retention.sh apply`, `scripts/backup/keep.sh`, `scripts/deploy/email-templates-sql.mjs`, `app.seo_snapshot_refresh`, `ch/2026-11-06-owner-todo-usage-noise.md` | Take as is; rename CarmaCars nouns. |
| Emails card and Cloudflare binding check (3) | PiggyBank (no column): G | `app.cf_email_setup`, `scripts/deploy/email-binding.sh`, `f/usage`, mig `0322` | Take as is; rename CarmaCars nouns. |
| Guide upkeep trigger (3) | PiggyBank (no column): G | `.github/workflows/guides.yml`, `f/guides/upkeep.ts` (`rewriteTargets`), `web/scripts/guide-upkeep.mjs` | Take as is; rename CarmaCars nouns. |
| Data health checks (17) (4) | PiggyBank (no column): A | mig `0441_data_health` (`app.data_health`, `data_health_fix`), `ch/11-07-data-health.md`, Admin Today card | Adapt to the concierge service: this brand's nouns and rules. |
| Owner fee privacy (5) | PiggyBank (no column): A | mig `1830_r35g_owner_fee_privacy`, `0156_owner_hide_revenue` | Adapt to the concierge service: this brand's nouns and rules. |
| Encrypted pay identity (SIN, void cheque) (5) | PiggyBank (no column): G | mig `0931_r35x_field_shifts_pay` (`staff_pay_identity`), `0730`, `0022` (same pattern as payout accounts), `l/security/` | Take as is; rename CarmaCars nouns. |
| Public sign-in code limits (5) | PiggyBank (no column): G | mig `0091_phone_sign_in` (`signin_phone_*`, `signin_confirm_*`), `0154` (`esign_code_minutes`), `s/auth-sms.ts` | Take as is; rename CarmaCars nouns. |
| Never-send-twice guard on staff and customer messages (5) | PiggyBank (no column): G | mig `0900_r35v_fewer_repeats` (`notify_repeat_window_minutes` 30, `notify_merge_window_minutes` 2, `notify_reminder_confirm_gap_hours` 12), `l/email-combine.ts`, `ch/11-08-r35-fewer-repeat-messages.md` | Take as is; rename CarmaCars nouns. |
| Company address on documents (5) | PiggyBank (no column): G | mig `0079` | Take as is; rename CarmaCars nouns. |
| Microphone allowed for the site's own pages (5) | PiggyBank (no column): G | `l/security/csp.ts`, `web/scripts/serve.mjs`, security blueprint | Take as is; rename CarmaCars nouns. |
| Scraper guard on long-tail pages (5) | PiggyBank (no column): G | `web/custom-worker.ts`, `l/edge/{scraper-guard,bot-shield,crawlers}.ts`, `wf/cf-logs.yml`, `ch/2026-11-06-r27b-load-guard.md`, `ch/2026-11-06-r27b-load-texts-emails.md` | Take as is; rename CarmaCars nouns. |
| Database capacity for staff: public slots and cached-only mode (5) | PiggyBank (no column): G | mig `0535`, `web/custom-worker.ts`, `l/edge/scraper-guard.ts`, `wf/vps-health.yml` | Take as is; rename CarmaCars nouns. |
| Image optimizer path closed (5) | PiggyBank (no column): G | mig `1600`, `l/file-sniff.ts`, `99_r35sec_security.sql` | Take as is; rename CarmaCars nouns. |
| Field (crew) portal (7) | PiggyBank (no column): A | `web/src/app/staff/field/*`, `f/field`, `f/field-portal`, mig `0159_field_portal_design`, `0930_r35x_field_work` | Adapt to the concierge service: this brand's nouns and rules. |
| Investor portal (7) | PiggyBank (no column): A | `web/src/app/investor/*`, `f/investor`, mig `0031_staff_investor_portals`, `0150_owner_investor_portal_design` | Adapt to the concierge service: this brand's nouns and rules. |
| Portal cleanup: shared frame (7) | PiggyBank (no column): G | `web/src/features/portal/Chrome.tsx` | Take as is; rename CarmaCars nouns. |
| Portal design system rules (7) | PiggyBank (no column): G | `web/src/components/portal-ui/`, `portal-ui.css`, `pt--lux`, `pt--renter`, mig `0150`, `0152` | Take as is; rename CarmaCars nouns. |
| Assistant portal To do (Next up and lanes) (7) | PiggyBank (no column): A | mig `0158_va_portal_design` (guides only), `f/va/{QueueHome,FleetDay,lanes,carboard}.ts(x)`, `components/portal-ui/WaitTimer.tsx`, `styles/va.css` | Adapt to the concierge service: this brand's nouns and rules. |
| Which staff agreement a person signs (7) | PiggyBank (no column): A | mig `0197`, `f/person-agreements/model.ts` | Adapt to the concierge service: this brand's nouns and rules. |
| Booking page "Next step" and More actions menu (7) | PiggyBank (no column): G | `f/admin/{next-step.ts,NextStep.tsx}`, `next-step.test.ts`, e2e `offers-and-rentals.spec.ts` | Take as is; rename CarmaCars nouns. |
| Page groups, sections and the revamped look (7) | PiggyBank (no column): A | `f/admin/{hubs,revamp,settings-index/groups,ui}.ts(x)`, `f/staff/nav.ts`, mig `0450_row_car_photos`, `0451_fewer_pages_guides`, e2e `fewer-pages.spec.ts` | Adapt to the concierge service: this brand's nouns and rules. |
| Customer portal menus: at most five links, merged tabs (7) | PiggyBank (no column): G | `f/portal-nav/tabs.ts` (`movedTo`), `f/portal/menu.ts`, `f/owner/menu.ts`, `f/investor/menu.ts`, `tests/e2e/portals-revamp.spec.ts`, `ch/2026-11-06-portals-revamp.md` | Take as is; rename CarmaCars nouns. |
| View as matches the person's own portal (7) | PiggyBank (no column): G | mig `0325`, `tests/e2e/signin.spec.ts` | Take as is; rename CarmaCars nouns. |
| Staff parity and Visitors tabs (7) | PiggyBank (no column): G | mig `0500`, `0501`, `99_consolidation.sql`, `f/admin/hubs.test.ts`, `f/staff/nav.test.ts` | Take as is; rename CarmaCars nouns. |
| Choose a portal and no renter portal for Admins (7) | PiggyBank (no column): G | `f/access/PortalChooser.tsx`, `cc_last_portal` | Take as is; rename CarmaCars nouns. |
| One shared page per object, one filter rule (7) | PiggyBank (no column): G | `f/booking-page`, `f/vehicle-page`, `f/listing-page`, `f/requests-page`, `f/list-filters`, mig `0600`, `0620`, `tests/e2e/shared-pages.spec.ts` | Take as is; rename CarmaCars nouns. |
| Small pop-ups on a schedule: 'What's new' (8) | PiggyBank (no column): G | mig `2730_r43_whats_new`, `f/whats-new`, `s/whats-new.ts`, `l/whats-new.ts`, `sa/whats-new.ts`, `docs/releases/` | Take as is; rename CarmaCars nouns. |
| Sort control on every list (8) | PiggyBank (no column): G | mig `2580_r41_newest_first`, `l/sort.ts`, `f/list-filters` | Take as is; rename CarmaCars nouns. |
| Motion layer (8) | PiggyBank (no column): G | mig `0070`, `web/tests/e2e/motion.spec.ts` | Take as is; rename CarmaCars nouns. |
| Photos shrunk in the browser before upload (8) | PiggyBank (no column): G | `l/image-shrink.ts` (unit tests) | Take as is; rename CarmaCars nouns. |
| Staff screen polling pace (8) | PiggyBank (no column): G | `l/poll/poll.ts`, `ch/2026-11-06-owner-todo-usage-noise.md` | Take as is; rename CarmaCars nouns. |
| Error page says whose problem it is (8) | PiggyBank (no column): G | `app/error.tsx`, `app/global-error.tsx`, `l/client-error/ErrorPanel.tsx`, `recover.ts` | Take as is; rename CarmaCars nouns. |
| No jump to the top on same-page clicks (8) | PiggyBank (no column): G | `components/{Link,GetForm,QuickRange,DateInput,DateRangePicker}.tsx`, `l/nav/same-page.ts`, `l/nav/nav.test.ts` | Take as is; rename CarmaCars nouns. |
| One primary action, the rest under More (8) | PiggyBank (no column): G | `f/admin/{MoreMenu.tsx,jumpPages.ts}`, `components/BrandMark.tsx`, classes `hd-act`/`hd-lbl` | Take as is; rename CarmaCars nouns. |
| Moments of motion (8) | PiggyBank (no column): G | mig `1055`, `src/features/motion` | Take as is; rename CarmaCars nouns. |
| Booking and checklist progress motion (8) | PiggyBank (no column): G | mig `2130`, `features/motion/Progress.tsx` | Take as is; rename CarmaCars nouns. |
| Notification timing settings (9) | PiggyBank (no column): G | mig `0018_notifications` (`notify_*`), `0430_booking_moments` (`notify_pickup_soon_hours` 2, `notify_return_soon_hours` 3, `notify_late_first_minutes` 15, `notify_pickup_unrecorded_minutes` 30, `notify_not_back_minutes` 15), `/admin/settings` Text alerts + Program > Email and notifications | Take as is; rename CarmaCars nouns. |
| Email capacity wording (9) | PiggyBank (no column): G | mig `1501_r35c_email_capacity`, `0043_email_cap` (`notify_count_auth_emails`), `0531`, `1750_r35_email_cloudflare_first` (`notify_cf_daily_budget`, `cf_email_enabled`), `2570_r41_ses` (`email_ses_daily_max`, `email_ses_marketing`), `2600`, `f/usage` (`emailCapLabel`) | Take as is; rename CarmaCars nouns. |
| Email footer contact values (9) | PiggyBank (no column): G | mig `2427_r40_outbox_contact_values`, `1851_r35g2_phone_number`, `emails/build.mjs` | Take as is; rename CarmaCars nouns. |
| Event to outbox engine (9) | PiggyBank (no column): G | mig `0018_notifications`, `0023_notification_wiring`, `0017` (`app.emit_event`), tables `notification_outbox`, `notification_catalogue`, `staff_digest_items`, `notifications`, `notification_preferences` | Take as is; rename CarmaCars nouns. |
| Outbox decisions, consent and suppression (9) | PiggyBank (no column): G | mig `0018` (`app.has_marketing_consent`, `app.email_suppressed`, `app.unsubscribe`, `app.outbox_record_bounce`) | Take as is; rename CarmaCars nouns. |
| Send priority classes and daily cap rules (9) | PiggyBank (no column): G | mig `0018` (`notify_daily_cap`, `notify_monthly_cap`, `notify_class_limits`, `notify_marketing_*`, `notify_backoff_minutes`, `notify_sending_lock_minutes`, `notify_max_attempts`), `0043_email_cap`; function `app.outbox_claim` | Take as is; rename CarmaCars nouns. |
| Notification exception thresholds (9) | PiggyBank (no column): G | mig `0018`, `0023_notification_wiring` (`app.notify_followups`) | Take as is; rename CarmaCars nouns. |
| Email duplicate-avoidance wiring rules (9) | PiggyBank (no column): G | mig `0023`, `0018`, `ch/0018_notifications.md` | Take as is; rename CarmaCars nouns. |
| Hand-added charge line emails (9) | PiggyBank (no column): G | mig `0024_gap_fixes` (`app.manual_charge_after`, `app.ntf_payload_base`) | Take as is; rename CarmaCars nouns. |
| Marketing waits for the mailing address (9) | PiggyBank (no column): G | mig `0034_audit_fixes`, `0035_launch_audit` (`app.outbox_claim`, `public.server_unsubscribe`) | Take as is; rename CarmaCars nouns. |
| Staff reply and renter reply on a booking (9) | PiggyBank (no column): G | mig `0033_gap_close` (`app.staff_send_message`, `public.renter_send_message`, `public.my_booking_messages`) | Take as is; rename CarmaCars nouns. |
| Unstaffed-function emails go to Admins in their digest (9) | PiggyBank (no column): G | mig `0322`/`0583`, `app.staff_fallback_urgent`, `ch/2026-11-06-owner-todo-usage-noise.md` | Take as is; rename CarmaCars nouns. |
| Cloudflare-first email budget release (9) | PiggyBank (no column): G | mig `0535`, `send-outbox` Edge Function | Take as is; rename CarmaCars nouns. |
| Notification speed: settings read once (9) | PiggyBank (no column): G | mig `0827` | Take as is; rename CarmaCars nouns. |
| Per-item interest (12) | PiggyBank (no column): A | mig `0086` | Adapt to the concierge service: this brand's nouns and rules. |
| Sales brings in suppliers (12) | PiggyBank (no column): A | mig `0340`, `0342`, `/staff/owner-leads` | Adapt to the concierge service: this brand's nouns and rules. |
| Visitor signal thresholds as settings (12) | PiggyBank (no column): G | mig `0060_live_visitors_chat` (`visitor_live_minutes`, `visitor_spree_cars`, `visitor_spree_minutes`, `visitor_returning_visits`, `visitor_offer_no_answer_hours`, `visitor_proposal_opens`, `visitor_pay_left_minutes`, `visitor_request_stopped_minutes`, `visitor_followup_tasks`), `0103` (`visitor_heartbeat_seconds`) | Take as is; rename CarmaCars nouns. |
| Lead alert burst and money alert rules (12) | PiggyBank (no column): G | mig `0460_lead_alerts` (`notify_lead_new`, `notify_lead_burst_count`, `notify_lead_burst_minutes`), `0462` (`alert_money_threshold_cents`, `alert_escalate_minutes`, `alert_brief_enabled`), `0465` (`alert_complaint_words`), `0466` (`alert_burst_count`) | Take as is; rename CarmaCars nouns. |
| Next lead order and old leads (12) | PiggyBank (no column): G | mig `1152`, `2428_r40_old_leads_in_pool`, `0950` (`app.sl_open_pool`), `2411_r40_leads` | Take as is; rename CarmaCars nouns. |
| Lead intent score settings (12) | PiggyBank (no column): G | mig `1506_r35c_lead_intent` (`app.intent_extract`, `intent_scores`, `app.job_intent`, `intent_hot_score`, `intent_warm_score`), `1703_r35fix_intent_channels`, `s/intent-ai.ts`, `f/intent` | Take as is; rename CarmaCars nouns. |
| My sales figures and first-reply target (12) | PiggyBank (no column): G | mig `0057` (`app.sales_figures`, `app.sales_revenue_cents`, `request_response_target_minutes`), `/va/my-sales`, `/admin/staff/[id]/sales` | Take as is; rename CarmaCars nouns. |
| What is recorded, privacy of visitor signals (12) | PiggyBank (no column): G | mig `0060_live_visitors_chat`, `web/src/lib/track/shared.ts` | Take as is; rename CarmaCars nouns. |
| Beacon path and rate limits (12) | PiggyBank (no column): G | mig `0060` | Take as is; rename CarmaCars nouns. |
| Visitor follow-up tasks (12) | PiggyBank (no column): G | mig `0060` | Take as is; rename CarmaCars nouns. |
| Contact capture rules (what, when, limits) (12) | PiggyBank (no column): G | mig `0090_contact_capture`, `useCapture`, `api/capture` | Take as is; rename CarmaCars nouns. |
| Account opened by a captured form (12) | PiggyBank (no column): G | mig `0090` | Take as is; rename CarmaCars nouns. |
| Unverified session (cc-pending) threat model (12) | PiggyBank (no column): G | mig `0090` | Take as is; rename CarmaCars nouns. |
| "Continue your request" email and retention (12) | PiggyBank (no column): G | mig `0090` | Take as is; rename CarmaCars nouns. |
| Extra tracking events for signals (analytics consent only) (12) | PiggyBank (no column): G | mig `0086`, `web/src/lib/track/shared.ts` | Take as is; rename CarmaCars nouns. |
| Live heartbeat and "on the site now" (12) | PiggyBank (no column): G | mig `0103_live_visitors_heartbeat` | Take as is; rename CarmaCars nouns. |
| Live signals: events kept until the beacon starts (12) | PiggyBank (no column): A | `web/src/lib/track/emit.ts`, /book | Adapt to the concierge service: this brand's nouns and rules. |
| Name a live visitor (12) | PiggyBank (no column): A | mig `0190_quo_contacts_visitor_names` (`app.visitor_who`, `app.visitor_chat_name`, `app.assert_live_staff`, `live_name`) | Adapt to the concierge service: this brand's nouns and rules. |
| Sales remote duties, touches and availability (12) | PiggyBank (no column): A | mig `0174_sales_work_modes` (`sales_touches`, `sales_availability`, `app.swm_*`), `f/sales/{RemoteDuties,AvailabilityForm,SalesModesAdmin}.tsx` | Adapt to the concierge service: this brand's nouns and rules. |
| Sales work mode rules and locked months (12) | PiggyBank (no column): A | mig `0174` (`app.swm_rate`, `app.swm_snapshot`, `app.commission_retier`, `app.sales_month_progress`, `app.job_commission_month`), `/va/my-sales` | Adapt to the concierge service: this brand's nouns and rules. |
| Live chat counts, alerts and auto-close (12) | PiggyBank (no column): G | mig `0370`, `0371`, `app.job_chat_auto_close`, `chat_counts` | Take as is; rename CarmaCars nouns. |
| Visitors page (Live now, History, map) and Show contact (12) | PiggyBank (no column): A | mig `0311`, `/admin/visitors`, `f/live/contact.ts`, `f/live-map/model.ts`, suites `live-map.spec.ts`, `visitor-history.spec.ts` | Adapt to the concierge service: this brand's nouns and rules. |
| Missed calls and Hot visitors become leads (12) | PiggyBank (no column): A | mig `0950`, `0969`, `app.job_capture` | Adapt to the concierge service: this brand's nouns and rules. |
| Leads open to every salesperson: pacing and cap (12) | PiggyBank (no column): G | mig `1152`, `app.sl_cap` | Take as is; rename CarmaCars nouns. |
| SEO data loads (13) | PiggyBank (no column): A | `web/scripts/{seo-data,seo-import}.mjs`, `web/scripts/seo-photos/`, `wf/seo-data.yml`, `seo-import.yml`, `seo-photos.yml`, mig `0149`, `2001` | Adapt to the concierge service: this brand's nouns and rules. |
| Search growth loop settings (13) | PiggyBank (no column): G | mig `1860_r35g3_seo_loop` (`seo_click_goal`, `seo_low_ctr_pct`, `seo_low_ctr_min_impressions`, `seo_digest_on`), `2350` (`seo_striking_min_pos`, `_max_pos`), `2640` (`gsc_sync_on`, `gsc_rewrite_on`, `gsc_rewrite_daily_max`, `gsc_inspect_daily_max`), `1103`, `web/scripts/gsc-coverage.mjs`, `gsc-search.mjs`, email `staff_seo_digest` | Take as is; rename CarmaCars nouns. |
| IndexNow and sitemap limits (13) | PiggyBank (no column): G | mig `0097` (`indexnow_*`), `1101_r35m_indexnow_backoff`, `0095` (`place_sitemap_file_urls`, `place_hubs_index`) | Take as is; rename CarmaCars nouns. |
| Listing intake queue (13) | PiggyBank (no column): A | mig `0022` (`listing_intakes`, `listing_jobs`, `provider_calls`, `app.claim_listing_jobs`, `app.review_listing`, `app.listing_cost_report`) | Adapt to the concierge service: this brand's nouns and rules. |
| Editable site settings and content blocks (13) | PiggyBank (no column): A | mig `0022` (`site_settings`, `site_content_blocks`, `app.public_site_settings`, `app.public_site_content`) | Adapt to the concierge service: this brand's nouns and rules. |
| Listing worker, budgets and fallbacks (13) | PiggyBank (no column): A | mig `0032_pipeline_documents` (`app.worker_claim_listing_jobs`, `app.listing_budget`, `app.listing_job_context`, `app.retry_listing_job`, `provider_calls.units`), `web/src/features/listing/worker.ts`, `/api/jobs/listing`, `custom-worker.ts` | Adapt to the concierge service: this brand's nouns and rules. |
| Car copy written by itself: facts, structure, checks (13) | PiggyBank (no column): G | mig `0061_seo`, `web/src/features/seo/copy.ts`, `CarCopyPanel` | Take as is; rename CarmaCars nouns. |
| Landing pages (places and uses) (13) | PiggyBank (no column): G | mig `0061`, `0068_seo_speed`, `web/scripts/content/seo-content.json` | Take as is; rename CarmaCars nouns. |
| Guides (articles) and technical SEO details (13) | PiggyBank (no column): G | mig `0061`, `0068`, `web/tests/lint/seo-audit.mjs` | Take as is; rename CarmaCars nouns. |
| Vehicle page sitemaps, IndexNow sweep, cost guardrails (13) | PiggyBank (no column): G | mig `0097`, `web/src/lib/edge/page-cache.ts` | Take as is; rename CarmaCars nouns. |
| IndexNow back-off and hub sitemap (13) | PiggyBank (no column): G | mig `0104_audit3_fixes`, `0102`, `web/src/server/seo-job.ts` | Take as is; rename CarmaCars nouns. |
| Partner car titles, gearbox/colour case, trim address (13) | PiggyBank (no column): G | mig `0104` | Take as is; rename CarmaCars nouns. |
| Intent landing pages and matching rules (13) | PiggyBank (no column): G | mig `0095`, `web/src/features/seo/` | Take as is; rename CarmaCars nouns. |
| AI crawler robots, llms.txt facts, answer blocks (13) | PiggyBank (no column): G | `web/src/features/seo/crawlers.ts`, `facts.ts`, `llms.ts`, `web/src/components/AnswerBlock.tsx` | Take as is; rename CarmaCars nouns. |
| Root-level sitemaps and Search Console submission plan (13) | PiggyBank (no column): G | mig `0124`, `.github/workflows/gsc.yml`, `web/scripts/gsc.mjs` | Take as is; rename CarmaCars nouns. |
| Stable public fleet order (13) | PiggyBank (no column): G | mig `0126_fleet_order` | Take as is; rename CarmaCars nouns. |
| Sitemap shape follows Admin switches at once (13) | PiggyBank (no column): A | mig `0119`, suite 55 | Adapt to the concierge service: this brand's nouns and rules. |
| Each address in one sitemap file (13) | PiggyBank (no column): A | mig `0115`, `0124`, `0128` | Adapt to the concierge service: this brand's nouns and rules. |
| Search scope Full/Core and the crawler CPU guard (13) | PiggyBank (no column): G | mig none for the scope (`program_settings.search_scope`), `l/edge/crawl-scope.ts`, `l/edge/bot-shield.ts`, `/admin/settings` Vehicle pages | Take as is; rename CarmaCars nouns. |
| Every page in search and sitemap lastmod (13) | PiggyBank (no column): G | mig `1100`, `docs/runbooks/release.md`, `features/seo/lastmod.ts` | Take as is; rename CarmaCars nouns. |
| Index coverage buckets and IndexNow sizes (13) | PiggyBank (no column): G | mig `1101`, `1103`, `features/seo/coverage.ts` | Take as is; rename CarmaCars nouns. |
| Positive SEO copy rule and car data (13) | PiggyBank (no column): G | mig `2000`, `2001` | Take as is; rename CarmaCars nouns. |
| Languages: how they are built (13) | PiggyBank (no column): G | mig `2004` | Take as is; rename CarmaCars nouns. |
| Phone number box (gate) (14) | PiggyBank (no column): A | `f/phone-gate`, `api/phone-gate`, mig `0280`, `0490` | Adapt to the concierge service: this brand's nouns and rules. |
| Affiliate coverage link (14) | PiggyBank (no column): A | `app/go/coverage`, `/admin/settings/coverage-affiliate` | Adapt to the concierge service: this brand's nouns and rules. |
| Contact-capture follow-up (14) | PiggyBank (no column): G | mig `0090_contact_capture` (`capture_*`), `0320` (`capture_followup_days`), email `renter_continue_request` | Take as is; rename CarmaCars nouns. |
| Why an address lookup failed is logged (14) | PiggyBank (no column): A | `web/src/app/api/address` | Adapt to the concierge service: this brand's nouns and rules. |
| Address lookup gives the parts (14) | PiggyBank (no column): G | mig `0130`, `maps/google.test.ts` | Take as is; rename CarmaCars nouns. |
| Legal name alone on invoices, receipts and statements (18) | PiggyBank (no column): A | mig `0321`, `0322`, `f/documents/pdf.ts`, `pdf-company.test.ts` | Adapt to the concierge service: this brand's nouns and rules. |
| Licence read checks (19) | PiggyBank (no column): G | mig `0602_licence_reader`, `0130`, `f/licence`, `s/licence-read.ts`, `sa/driver-licence.ts`, `ch/11-07-licence-reader.md` | Take as is; rename CarmaCars nouns. |
| Identity review count = what is approved (19) | PiggyBank (no column): G | mig `0780`, `99_r33l_admin_fixes.sql` | Take as is; rename CarmaCars nouns. |
| Unanswered queue (26) | PiggyBank (no column): G | mig `1061_r35k_clock_partners_unanswered` (`unanswered_sla_minutes`), `2321_r37_calls_first`, `/admin/unanswered`, `/staff/unanswered`, `f/unanswered` | Take as is; rename CarmaCars nouns. |
| Bug report (26) | PiggyBank (no column): G | mig `2340_r37_bug_reports`, `sa/bug-reports.ts`, `f/bug-report`, `api/bug-report` | Take as is; rename CarmaCars nouns. |
| Release 'What's new' feed for staff (26) | PiggyBank (no column): G | mig `2730_r43_whats_new`, `docs/releases/*.md`, `scripts/gen-release-notes.mjs` | Take as is; rename CarmaCars nouns. |
| Scheduled operations jobs (26) | PiggyBank (no column): G | mig `0020` (`app.job_ops_watch`, `app.job_deposits_due`, `app.job_expiry_watch`, `app.job_reconcile`), `0015` | Take as is; rename CarmaCars nouns. |
| Staff scorecard (26) | PiggyBank (no column): G | mig `0033` (`app.staff_scorecard`), `/va/scorecard`, `/admin/staff/[id]/scorecard` | Take as is; rename CarmaCars nouns. |
| Renter document review without a task (26) | PiggyBank (no column): G | mig `0078` | Take as is; rename CarmaCars nouns. |
| Nobody real on staff yet and tasks close by rule (26) | PiggyBank (no column): G | mig `0078` | Take as is; rename CarmaCars nouns. |
| To do grouping and stale duplicate flags (26) | PiggyBank (no column): G | mig `0104` | Take as is; rename CarmaCars nouns. |
| Staff To do without stale or duplicate tasks (26) | PiggyBank (no column): G | mig `0325`, `app.task_merge_new`, `l/portal-ui/time.ts` | Take as is; rename CarmaCars nouns. |
| Address autofill and official-form coverage tests (28) | PiggyBank (no column): G | `f/forms/address-coverage.test.ts`, `f/official-forms/not-mapped.ts`, `f/blindspot/boxes.ts` | Take as is; rename CarmaCars nouns. |
| Time-of-day-proof database tests (28) | PiggyBank (no column): G | `supabase/tests/99_now_board.sql`, `99_lead_time_partner_pricing.sql` | Take as is; rename CarmaCars nouns. |
| No sideways scroll crawl (28) | PiggyBank (no column): G | `web/src/styles/core.css`, `web/tests/lint/crawl-roles.mjs` | Take as is; rename CarmaCars nouns. |

### Rows in R2

| Inventory row (section) | Mark | CarmaCars files to open | What to build or change here |
|---|---|---|---|
| Self-QA checks (2) | PiggyBank (no column): A | `web/scripts/selfqa-checks.mjs`, `l/selfqa-checks.test.ts` | Money totals and data shapes once payments exist |
| Data health nightly (3) | PiggyBank (no column): G | mig `0441_data_health`, `0442_data_health_guides`, `ch/11-07-data-health.md` | Port `0441`/`0442` checks for this business's tables |
| Status flows table + history (4) | PiggyBank (no column): G | mig `0011_status_flows` | Card application and concierge order flows |
| Limited views (5) | PiggyBank (no column): G | mig `0012_security`, `docs/permissions.md` | security_barrier views for staff who see rows but not money columns |
| Approval and money-limit guards (5) | PiggyBank (no column): G | mig `0012_security`, `0011_status_flows`, `0970_r35z_roles_alerts` | Refund limits by role, no self-approval |
| In-window access (5) | PiggyBank (no column): A | `docs/permissions.md` s2 | Staff see a customer only while their item is open |
| Signed file links (5) | PiggyBank (no column): G | `i/storage/sign.ts`, `app/d/[token]`, `app/files/[kind]/[key]`, `api/storage/[...key]` | Port `i/storage/sign.ts`, `app/d/[token]` |
| View-as (read-only) (5) | PiggyBank (no column): G | `l/security/view-as-guard.ts`, `s/view-as.ts`, `api/view-as/{start,exit}`, mig `0036_sign_in`, `2425_r40_view_as_unonboarded_field`, `/read-only` | Port `l/security/view-as-guard.ts`, `s/view-as.ts`, `/read-only` |
| Forced acceptance of updated terms (5) | PiggyBank (no column): G | mig `0721_updated_terms_acceptance`, `f/terms`, `s/terms.ts`, `/admin/settings/terms` | Port `0721`, `f/terms`, `s/terms.ts` |
| Account deletion (5) | PiggyBank (no column): G | `sa/account-deletion.ts`, mig `0390_native_apps`, `0391_native_apps_guides` | Port `sa/account-deletion.ts` with customer accounts |
| Email + password sign-in and sign-up (6) | PiggyBank (no column): G | `/sign-in`, `/create-account`, `/choose-portal`, `l/auth/`, `sa/auth.ts`, mig `0036_sign_in` | Customer accounts on this business's own Auth (spec D5); staff never sign in here |
| Password links (6) | PiggyBank (no column): G | `/reset-password`, `/update-password`, `/link-expired`, `s/auth-links.ts`, email `account_password_reset` | Port `/reset-password`, `/update-password`, `/link-expired`, `s/auth-links.ts` |
| One confirmation email per sign-up (6) | PiggyBank (no column): G | mig `0045_one_confirmation_email`, `scripts/deploy/auth-templates.mjs`, `/verify` | Port `0045` and `auth-templates.mjs` |
| Sessions and edge refresh (6) | PiggyBank (no column): G | `l/auth/{session-cookie,edge-refresh,jwt-verify}.ts` | `kit/auth` `supabase-cookie.ts`, `supabase-jwt.ts` |
| Security notice emails (6) | PiggyBank (no column): G | emails `account_security_notice`, `owner_bank_details_changed` | Port `account_security_notice` |
| Change own sign-in email (6) | PiggyBank (no column): G | mig `0742_r33h_change_own_email` | Port `0742` |
| Self profile everywhere (6) | PiggyBank (no column): G | mig `0812_r34o_self_profile`, `s/self-profile.ts`, `/account/profile`, `/owner/profile`, `/staff/profile`, `/investor/profile`, `/admin/settings/profile` | Port `0812`, `s/self-profile.ts` for customer portal; staff profile lives at the hub |
| After-sign-in routing (6) | PiggyBank (no column): G | `s/after-sign-in.ts`, `s/portals.ts`, `app/app` | Port `s/after-sign-in.ts`, `s/portals.ts` |
| Customer (renter) portal (7) | PiggyBank (no column): A | `web/src/app/account/*`, `f/portal`, mig `0028_renter_portal`, `0152_renter_portal_design`, `0452_portals_guides`, `1203_r35h_still_needed`, `2422_r40_guides` | Cardholder portal (issuer agreed it can be fully modified; integration method in OPEN_QUESTIONS) |
| Address autofill (8) | PiggyBank (no column): A | `f/addresses`, `api/address`, `api/address/place`, `wf/addresses.yml`, `web/scripts/addresses/load.mjs`, mig `2120_r36x_ca_addresses` | Port `f/addresses`, `api/address` (Canadian address DB, `2120`) |
| Bookings search (8) | PiggyBank (no column): A | mig `0200_bookings_search` | Search by number, name, phone, email |
| XLSX/CSV/ZIP export (8) | PiggyBank (no column): G | `l/xlsx.ts`, `l/zip.ts`, `app/admin/reports/export`, `api/payments/export` | Port `l/xlsx.ts`, `l/zip.ts` |
| PDF generation (8) | PiggyBank (no column): G | `s/pdf-jobs.ts`, `api/jobs/pdf`, mig `0032_pipeline_documents` | Port `s/pdf-jobs.ts`, `api/jobs/pdf`, pdf-lib |
| Text alerts (customer choice) (9) | PiggyBank (no column): G | mig `0096_text_alerts`, `sa/notify-channel.ts`, `/account/notifications`, `/owner/notifications` | Port `0096`, `sa/notify-channel.ts` |
| Staff digests (9) | PiggyBank (no column): A | emails `staff_digest_*`, `staff_weekly_summary`, `emails/src/emails/_digest.mjs`, `f/notifications`, mig `0583_email_volume` | Port `_digest.mjs` and `staff_digest_*` for this business's roles |
| Reminders engine (9) | PiggyBank (no column): G | mig `0181_no_evening_reminder`, `0199_interview_reminder_text_only`, `2590_r41_reminders` | Port `2590_r41_reminders` |
| Calendar invites (ICS) (9) | PiggyBank (no column): G | `api/booking-ics/[token]`, `api/townhall-ics`, `api/ical/[token]` | Port `api/booking-ics/[token]` |
| Email the customer from the portal (10) | PiggyBank (no column): A | `f/messages`, mig `0187_portal_emails_deposits`, emails `renter_staff_message`, `insurance_staff_message` | Port `f/messages`, `0187`, `renter_staff_message` |
| Auto leads (12) | PiggyBank (no column): A | mig `0741`, `0950`, `2670` | Port `0741`, `0950`, `2670` sources |
| Bulk assignment (12) | PiggyBank (no column): G | mig `2411_r40_leads` | Port `2411_r40_leads` bulk part |
| Whole person on the lead (12) | PiggyBank (no column): G | mig `2411_r40_leads`, `0850_r35r_activity_log`, `f/activity` | Port `2411`, `0850`, `f/activity` |
| Person signals timeline (12) | PiggyBank (no column): G | mig `2411_r40_leads` | Port `2411` timeline |
| Sales dashboard + leaderboard (12) | PiggyBank (no column): G | `f/sales-leads/SalesDashboard.tsx`, `f/townhall/Townhall.tsx`, mig `0950`, `0970` | Port `f/sales-leads/SalesDashboard.tsx` |
| No credit for support (12) | PiggyBank (no column): G | mig `2330` | Port `2330` |
| Request-failure follow-up (12) | PiggyBank (no column): G | mig `2670`, `2671` | Port `2670`, `2671` |
| Drafts (finish later) (16) | PiggyBank (no column): G | mig `0148` | Port `0148` |
| Secondary contact (16) | PiggyBank (no column): G | mig `1302` | Port `1302` |
| Manual payments (cash, e-Transfer) (17) | PiggyBank (no column): G | mig `0044`, `0970`, `sa/manual-records.ts` | Port `0044`, `sa/manual-records.ts` |
| Payments view (Finance) (17) | PiggyBank (no column): G | `/admin/payments`, `/staff/payments`, `f/money`, `api/payments/export`, mig `0151` | Port `/admin/payments`, `f/money`, `0151` |
| Refunds and disputes (17) | PiggyBank (no column): G | mig `0005`, `0032`, `s/agreements/dispute-pack.ts`, email `renter_refund_issued`, `staff_dispute_opened` | Port `0005`, `s/agreements/dispute-pack.ts`, `renter_refund_issued`, `staff_dispute_opened` |
| Balance overdue chase (17) | PiggyBank (no column): G | email `renter_balance_overdue` | Port `renter_balance_overdue` |
| In-house e-signature everywhere (18) | PiggyBank (no column): G | `f/signing`, `s/signing/{certified,content,prepare}.ts`, `api/sign/prepare`, mig `0154`, `0186`, `0193`, `0720`, `0790` | Port `f/signing`, `s/signing/*`, `api/sign/prepare`, `0154`, `0186`, `0193`, `0720`, `0790` (SHARED_TODO: move to kit) |
| Sign links and sign-now (18) | PiggyBank (no column): G | `/sign/agreement/[token]`, `/sign/driver/[token]`, `/sign/owner/[token]`, `/admin/bookings/[number]/sign-now`, `s/sign-requests.ts` | Port `/sign/agreement/[token]`, `s/sign-requests.ts` |
| Agreement generation, versions, wording per booking (18) | PiggyBank (no column): A | `s/agreements/{bundle,versions}.ts`, `s/agreement-auto.ts`, `api/jobs/agreements`, `api/agreement-version/[token]/[which]`, mig `0154`, `0178`, `0198`, `0542` | Port `s/agreements/{bundle,versions}.ts`, `s/agreement-auto.ts`, `0154`, `0178`, `0198`, `0542` |
| Paper signature fallback (refused) (18) | PiggyBank (no column): G | mig `0044`, `0790`, mig `0720` | No paper signature for anyone since `0720` (`app.no_paper_guard` refuses it); every agreement goes through e-signature; old paper records stay readable and voidable. |
| Document store (18) | PiggyBank (no column): G | `f/documents`, `s/files.ts`, `app/*/documents/[id]`, mig `0001`, `0032`, emails `owner_document_due`, `staff_expiry_watch` | Port `f/documents`, `s/files.ts` |
| Forms drafts (18) | PiggyBank (no column): G | mig `0022`, `0094` | Port `0022`, `0094` |
| Reconciliation (22) | PiggyBank (no column): G | `s/money-steps.ts`, `/admin/reconciliation`, `/staff/reconciliation` | Port `s/money-steps.ts`, `/admin/reconciliation` |
| Fee audit at deploy (22) | PiggyBank (no column): A | `scripts/deploy/fee-audit.sh` | Port `fee-audit.sh` against this business's fee table |
| Guided actions (26) | PiggyBank (no column): G | `sa/guided.ts`, mig `0078`, `ch/10-21-guided-actions.md` | Port `sa/guided.ts`, `0078` |
| Approvals (26) | PiggyBank (no column): G | email `staff_approval_needed`, mig `0012` | Port `staff_approval_needed` |
| View-as and portals list (26) | PiggyBank (no column): G | `/admin/portals` | Port `/admin/portals` |
| Data health nightly (29) | PiggyBank (no column): G | mig `0441` | With data health |
| Request failure retry (29) | PiggyBank (no column): G | mig `2670` | With request-failure follow-up |
| Staff inactivity lock (5) | PiggyBank (no column): G | mig `1060_r35k_staff_onboarding` (`staff_inactive_lock_days` 10, `staff_inactive_warn_days` 7, `app.job_staff_inactivity`, `staff_profiles.last_seen_at`, `lock_reason`), `1062`, email `staff_inactivity_warning`, alert `staff_inactive_locked` | Take as is; rename CarmaCars nouns. |
| Drive API key kept hidden (5) | PiggyBank (no column): G | mig `0781` | Take as is; rename CarmaCars nouns. |
| One door for portals and second-factor rule (6) | PiggyBank (no column): G | mig `0030_admin_portal`, `0031_staff_investor_portals` (`app.door`, `app.admin_begin`, `app.admin_do`, `app.admin_save`, `app.admin_list`, `app.admin_read`, `request_response_target_minutes` 120) | Take as is; rename CarmaCars nouns. |
| Assistant portal limits (6) | PiggyBank (no column): G | mig `0031` (`app.va_list`, `app.va_read`, `app.va_do`, `app.va_guard_booking_edit`, `app.investor_do`, `staff_blocked_terms`, `task_rules approve_refund`/`investor_request`) | Take as is; rename CarmaCars nouns. |
| Function switcher and portals a person has (6) | PiggyBank (no column): G | mig `0033_gap_close`, `0036_sign_in` (`app.view_as_start`, `app.person_portals`, `app.admin_invite_account`, `app.admin_account_link`, `app.verify_accounts`, `app.admin_rail_counts`), `ch/2026-10-14-sign-in.md` | Take as is; rename CarmaCars nouns. |
| Renter account registration (6) | PiggyBank (no column): G | mig `0027_web_app`, `0028_renter_portal`, `0034` | Take as is; rename CarmaCars nouns. |
| Session refresh, landing and link handling (6) | PiggyBank (no column): G | `web/src/lib/auth/edge-refresh.ts`, mig `0036_sign_in`, `ch/2026-10-14-sign-in.md` | Take as is; rename CarmaCars nouns. |
| Show/Hide password and region cookie notice (6) | PiggyBank (no column): G | mig `0075_site_health_quiet`, `CookieBanner.tsx`, `custom-worker.ts` | Take as is; rename CarmaCars nouns. |
| Everyone's profile: display name and legal-name change (6) | PiggyBank (no column): G | mig `0812`, `f/portal/SelfProfile.tsx` | Take as is; rename CarmaCars nouns. |
| Notification jobs and run keys (9) | PiggyBank (no column): G | mig `0023_notification_wiring` (`app.job_notify_reminders`, `app.job_notify_scheduled`) | Take as is; rename CarmaCars nouns. |
| Alerts asked at the right moment (9) | PiggyBank (no column): G | mig `0523` | Take as is; rename CarmaCars nouns. |
| Sales work modes (12) | PiggyBank (no column): A | mig `0174`, `1106`, `1107`, `/staff/sales-start` | Adapt to the concierge service: this brand's nouns and rules. |
| Who a booking is credited to (sales credit) (12) | PiggyBank (no column): G | mig `0057_sales_tracking`, `0058_staff_commissions` (`app.sales_reassign`, `app.ops58`) | Take as is; rename CarmaCars nouns. |
| Staff commission rules (mechanics) (12) | PiggyBank (no column): G | mig `0058_staff_commissions` (`staff_commissions`, `app.commission_retier`, `staff_profiles.commission_bps`), `/admin/money/commissions` | Take as is; rename CarmaCars nouns. |
| People are tagged by what they are, not as renters (12) | PiggyBank (no column): G | mig `0470`, `99_person_roles.sql` | Take as is; rename CarmaCars nouns. |
| Long rentals + monthly (16) | PiggyBank (no column): A | mig `0148` (`server_periods_due`, `server_period_begin/done`, `server_period_charge_begin/_finish`), door `ops_read booking_periods`, `ops_do period_send_now` ; earlier: `0139`, `0331` | Adapt to the concierge service: this brand's nouns and rules. |
| Link outside payment to a booking (17) | PiggyBank (no column): G | mig `1081_r35l_stripe_link`, `s/stripe-events.ts`, `ch/11-08-r35-live-map-speed-stripe-link.md` | Take as is; rename CarmaCars nouns. |
| Issue an approved refund (17) | PiggyBank (no column): G | mig `0032` (`app.refund_issue_begin`, `app.refund_issue_finish`, `app.deposit_preview`) | Take as is; rename CarmaCars nouns. |
| Generated documents and who may download (17) | PiggyBank (no column): G | mig `0032` (`generated_documents`, `app.pdf_facts`, `app.file_access`, `app.file_record`), routes `/files/<kind>/<record>`, `/d/<token>` | Take as is; rename CarmaCars nouns. |
| Deposits stay holds, with re-authorize (17) | PiggyBank (no column): G | mig `0541`, `f/payments/stripe.ts` | Take as is; rename CarmaCars nouns. |
| Debit deposit processing fee (17) | PiggyBank (no column): G | mig `0750` | Take as is; rename CarmaCars nouns. |
| Finance countdowns (17) | PiggyBank (no column): G | mig `1010`, `app.drr_countdowns` | Take as is; rename CarmaCars nouns. |
| Supplier agreement set (18) | PiggyBank (no column): A | `f/owner-agreement(s)`, `docs/source/v2_*.md`, `web/scripts/gen-owner-agreements.mjs`, mig `0205`, `0640`, emails `owner_agreement_*`, `owner_cosigner_sign` | Adapt to the concierge service: this brand's nouns and rules. |
| Government forms filler (18) | PiggyBank (no column): A | `f/official-forms`, `s/government-forms.ts`, `web/scripts/forms-*.mjs`, `wf/forms-fetch.yml`, `docs/forms/official-forms.json`, mig `0047`, `0122`, `0822`, `0870`, `1000` | Adapt to the concierge service: this brand's nouns and rules. |
| Booking-level agreement versions (18) | PiggyBank (no column): G | mig `0542`, `0900` (`app.agreement_changes`), `0154` (`agreement_claim_check`, `esign_strict`, `esign_typed_fallback`, `esign_code_required`, `esign_code_minutes`), `s/signature-lines.ts` | Take as is; rename CarmaCars nouns. |
| Government form pre-fill data model (18) | PiggyBank (no column): A | mig `0022` (`app.registry_context`, `app.fill_government_form`, `app.fill_vehicle_government_forms`, `app.set_government_form_status`, `company_rin`, `signing_officer_*`) | Adapt to the concierge service: this brand's nouns and rules. |
| Official fillable PDFs: upload, map, use (18) | PiggyBank (no column): A | mig `0042` (`app.form_template_upload`, `app.form_template_map`, `app.form_template_preview`, `app.owner_form_official`, `app.owner_form_signed`, `pdf_templates.field_names`), `/admin/settings/forms`, `/owner/documents/forms/[id]/official` | Adapt to the concierge service: this brand's nouns and rules. |
| Signatures on paper (18) | PiggyBank (no column): G | mig `0044` (`paper_signatures`, `app.record_paper_signature`) | Take as is; rename CarmaCars nouns. |
| Signing without crashing: prepare per document, copies as jobs (18) | PiggyBank (no column): G | mig `0077`, `/api/sign/prepare`, `/api/jobs/pdf` | Take as is; rename CarmaCars nouns. |
| Official PDF filled without re-writing it (18) | PiggyBank (no column): A | `pdf-update.ts`, mig `0122_form_fillers` | Adapt to the concierge service: this brand's nouns and rules. |
| Original publisher PDFs stored and preferred (18) | PiggyBank (no column): A | mig `0122`, forms-fetch workflow | Adapt to the concierge service: this brand's nouns and rules. |
| Form field mapping rules (18) | PiggyBank (no column): A | form mapping, tests | Adapt to the concierge service: this brand's nouns and rules. |
| Agreement rendering fixes (18) | PiggyBank (no column): G | agreement PDF render, mig `0122` | Take as is; rename CarmaCars nouns. |
| E-sign steps for every signature (18) | PiggyBank (no column): G | mig `0193_esign_everywhere`, `f/signing/{terms,EsignFlow,PackageSignForm,certificate}.ts(x)`, `s/actions/esign.ts`, `s/signing/certified.ts`, email `document_signing_code`, suite `99_esign_everywhere.sql` | Take as is; rename CarmaCars nouns. |
| E-sign one-time code optional (18) | PiggyBank (no column): G | mig `0186`, `0154`, `f/signing/EsignFlow.tsx`, `certificate.ts` | Take as is; rename CarmaCars nouns. |
| Coverage details before a proof exists (18) | PiggyBank (no column): A | mig `0182` | Adapt to the concierge service: this brand's nouns and rules. |
| Renter profile changes after verification (19) | PiggyBank (no column): G | mig `1110_r35x_renter_dob`, `1302_r35a_secondary_contact`, `s/self-profile.ts` | Take as is; rename CarmaCars nouns. |
| Staff upload a renter's documents (19) | PiggyBank (no column): G | mig `0183` | Take as is; rename CarmaCars nouns. |
| Upload choices: camera or photo library (19) | PiggyBank (no column): G | `StaffDocUpload`, `r32-b` | Take as is; rename CarmaCars nouns. |
| Payouts (22) | PiggyBank (no column): A | `/admin/payouts`, `/owner/payouts`, mig `0196`, `0238`, emails `owner_payout_sent`, `staff_payouts_due` | Adapt to the concierge service: this brand's nouns and rules. |
| Record a manual payment and void (22) | PiggyBank (no column): G | mig `0044` (`app.record_manual_payment`, `app.void_manual_payment`, `manual_payments`), emails `owner_payment_recorded`, `owner_payment_reversed` | Take as is; rename CarmaCars nouns. |
| Late fee and debit-return rules in settings (22) | PiggyBank (no column): A | mig `0051_legal_texts_fixes`, `0056`, `0037`, `web/src/integrations/payments/stripe.ts`, `supabase/functions/owner-debit/run.ts` | Adapt to the concierge service: this brand's nouns and rules. |
| Pay for add-ons online (no card on file) (22) | PiggyBank (no column): A | mig `0079` | Adapt to the concierge service: this brand's nouns and rules. |
| Task rules and queues (26) | PiggyBank (no column): G | mig `0020` (`task_rules`, `quick_replies`, `app.raise_task`, `app.complete_task`, `app.snooze_task`, `app.wake_tasks`, `app.escalate_task`, views `work_queue`, `va_*_queue`, `admin_queue`) | Take as is; rename CarmaCars nouns. |
| Guided To do prompts (26) | PiggyBank (no column): G | mig `0078` | Take as is; rename CarmaCars nouns. |
| Staff assistant: model, tools and confirm flow (26) | PiggyBank (no column): G | mig `0080`, `web/src/features/assistant/tools.ts`, `api/staff/assistant` | Take as is; rename CarmaCars nouns. |

### Rows in R3

| Inventory row (section) | Mark | CarmaCars files to open | What to build or change here |
|---|---|---|---|
| Usage-based degrade to saved copy (1) | PiggyBank (no column): G | mig `1860_r35g3_seo_loop`, `l/edge/page-cache.ts` | Server-side counters only (no Cloudflare usage API) |
| Usage guard (3) | PiggyBank (no column): G | mig `0080_usage_guard_assistant`, `0221_usage_alert_texts`, `0320_owner_todo_usage_noise`, `0323_usage_alerts_in_app`, `f/usage`, `wf/usage.yml`, `web/scripts/cf-usage.mjs`, `api/jobs/usage`, `/admin/settings/usage` | Ledger for AI, email, maps; arrives with AI features |
| Google Maps daily caps (3) | PiggyBank (no column): G | mig `0113_maps_daily_cap`, `i/maps/{budget,address-book}.ts` | Only if Google Places is used for address autofill |
| Account merge (4) | PiggyBank (no column): G | mig `0955_r35y_account_merge`, email `renter_accounts_merged` | Port `0955` and email `renter_accounts_merged` |
| SSRF guard on partner feeds/photos (5) | PiggyBank (no column): G | `ch/11-11-r35-security-audit.md`, `s/drive-import.ts` | When any outside URL is fetched (photo import, feeds) |
| Google OAuth sign-in (6) | PiggyBank (no column): G | `s/oauth-sign-in.ts`, `l/auth/oauth.ts`, `app/auth/{oauth,callback}` | Port `s/oauth-sign-in.ts`, `l/auth/oauth.ts` |
| Sign-in settings (6) | PiggyBank (no column): G | `s/sign-in-settings.ts` | Port `s/sign-in-settings.ts` |
| OAuth server + MCP connector (6) | PiggyBank (no column): G | `api/oauth/*`, `/oauth/authorize`, `api/mcp`, `f/api-access`, mig `0562_api_access`, `0732_connector_admin_actions`, `0810_r34o_book_now_connector`, `1156_r35g_connector_admin_ops`, `1873_r35gaps4_connector_claim_files` | Port `api/oauth/*`, `api/mcp`, `0562`, `0732`; tools named for this business |
| API keys (bearer) (6) | PiggyBank (no column): G | mig `0562_api_access`, `sa/api-access.ts` | Port `0562`, `sa/api-access.ts` |
| Partner portal (no sign-in key link) (7) | PiggyBank (no column): A | `/partners/portal/[id]/[key]`, `app/partner-widget/[partner]`, `app/partner-feed/[partner]`, `s/referral/portal.ts` | Business-admin portal for concierge partners |
| Site search (header) (8) | PiggyBank (no column): G | `f/search`, `api/search/{index,mine}`, mig `0561_site_search`, `/admin/search` | Port `f/search`, `api/search/{index,mine}`, `0561` |
| Email volume pacing (9) | PiggyBank (no column): G | mig `0583_email_volume`, `ch/11-06-email-volume.md` | Port `0583` with campaigns |
| Inbound email (9) | PiggyBank (no column): G | `infra/cloudflare/email-forwarder/worker.js`, `l/platform/inbound-email.ts`, `api/inbound/{ask,turo}` | Port `infra/cloudflare/email-forwarder/`, `l/platform/inbound-email.ts`, `api/inbound/ask` |
| Staff quiet hours + focus mode (9) | PiggyBank (no column): G | mig `0466_staff_alerts_features`, `1872_r35gaps4_staff_quiet_texts_emails` | Own per-person quiet hours |
| Web push + native push (9) | PiggyBank (no column): G | `f/push`, `l/push/{webpush,fcm}.ts`, `s/push.ts`, `api/jobs/push`, mig `0300_push_notifications`, `0463_customer_push_topics`, `0523_alert_prompts_app_links`, `scripts/deploy/vapid.sh` | Port `f/push`, `l/push/webpush.ts`, `0300`, `vapid.sh` |
| Customer push topics (9) | PiggyBank (no column): G | mig `0463_customer_push_topics` | Port `0463` |
| Comeback emails (9) | PiggyBank (no column): G | emails `renter_comeback_1w`, `renter_comeback_1m` | Port `renter_comeback_1w`, `renter_comeback_1m` |
| Live chat (10) | PiggyBank (no column): G | `f/chat`, `s/chat.ts`, `api/chat`, mig `0060_live_visitors_chat`, `0100_games3_chat_greeting`, `0370_live_chat_ai_autoclose`, email `renter_chat_transcript`, `staff_chat_waiting` | Port `f/chat`, `s/chat.ts`, `api/chat`, `0060`, `0370`, emails `renter_chat_transcript`, `staff_chat_waiting` |
| Meta messaging (Messenger, Instagram, WhatsApp) (10) | PiggyBank (no column): G | `i/meta-messaging.ts`, `api/webhooks/meta`, mig `2110_r36x_auto_replies` | Plus Telegram (primary) through the same inbox |
| AI auto-replies on all channels (10) | PiggyBank (no column): A | `f/auto-reply/{faq.ts,AutoReplies.tsx}`, `s/auto-reply.ts`, `api/inbound/ask`, mig `2110_r36x_auto_replies`, `2515_r40_go_live_settings` | Port `f/auto-reply`, `s/auto-reply.ts`, `2110`; answers from this business's FAQ |
| LLM adapter (Workers AI) + fake (11) | PiggyBank (no column): G | `i/llm/{workers-ai,fake,index}.ts` | Port `i/llm/*` |
| AI budget by feature (11) | PiggyBank (no column): G | mig `0133_ai_budget_and_assistant_tools`, `i/ai/{guard,paused}.ts` | Port `0133`, `i/ai/{guard,paused}.ts` |
| Claude connector (MCP) (11) | PiggyBank (no column): G | `api/mcp`, mig `0562`, `0732`, `0810`, `1156`, `1873` | With the OAuth server row |
| AI chat answers (11) | PiggyBank (no column): G | `s/chat.ts`, mig `0370` | With live chat |
| AI auto-replies (11) | PiggyBank (no column): A | `s/auto-reply.ts` | With live chat |
| AI lead intent reading (11) | PiggyBank (no column): A | `s/intent-ai.ts`, mig `1506_r35c_lead_intent`, `1703_r35fix_intent_channels` | Port `s/intent-ai.ts`, `1506`, `1703` |
| AI SEO writing queue (11) | PiggyBank (no column): G | `web/scripts/seo-queue.mjs`, `wf/seo-queue.yml`, `s/seo-job.ts`, mig `1860_r35g3_seo_loop` | Port `seo-queue.mjs`, `s/seo-job.ts`, `1860` (run in the tick, not a scheduled workflow, spec D9) |
| One-click visitor actions (12) | PiggyBank (no column): A | mig `0086` | Port `0086` actions (invite to chat needs live chat) |
| Live map (12) | PiggyBank (no column): A | `f/live-map`, `/admin/live-map`, `api/staff/live-map`, `web/scripts/live-map/`, mig `0242`, `0311`, `1064`, `1080` | Port `f/live-map`, `api/staff/live-map` Admin only, always dark, two-step sign-in (`0242`, `0243`, `0311`); the early GTA-only description is superseded. |
| Region and scope switches (13) | PiggyBank (no column): G | mig `2350_r37_seo_market`, `2402_r40_seo_scope`, `2403` | Port `2350`, `2402`, `2403` |
| Page families (13) | PiggyBank (no column): A | `f/{events,airports,rent-vs-own}`, `/events`, `/airport-car-rental`, `/body-shop`, `/detailing`, mig `2003`, `0121`, `0123` | Port `f/events` and `0121`/`2003` page family pattern |
| Longer pages from real data (13) | PiggyBank (no column): G | mig `1100_r35m_seo_depth`, `2000_r36s_positive_copy_demand_steer` | Port `1100`, `2000` rules |
| Reviews on SEO pages (13) | PiggyBank (no column): G | mig `2002_r36s_reviews_everywhere`, `web/src/components/Reviews.tsx` | Port `2002`, `Reviews.tsx`; `kit/seo` `reviews-ld.ts` only with real reviews |
| Writing kit (13) | PiggyBank (no column): G | `f/kit`, `ch/10-24-writing-kit.md` | Port `f/kit` |
| SEO batches doc (13) | PiggyBank (no column): G | `docs/seo-batches.md`, `seo/batches` | Port `docs/seo-batches.md` |
| Catalogue listing + filters (14) | PiggyBank (no column): A | `/cars`, `f/fleet`, mig `0102`, `0126`, `0352`, `0520`, `0035`, `0065` | Concierge offers list (discounts by category) |
| Item page (14) | PiggyBank (no column): A | `/cars/[slug]`, `f/car`, `f/vehicle-page`, `f/listing-page` | Offer page with the request button |
| Exit intent (14) | PiggyBank (no column): G | mig `0101` | Port `0101` |
| Greeting by name (14) | PiggyBank (no column): G | mig `0324`, `ch/11-06-greeting-name.md` | Admin To do greeting name only (Settings > My profile stores `users.greeting_name`, mig `0324`); it is not a returning-visitor greeting (that is `0100`/`0060`, see Live chat). |
| PWA manifest + install (14) | PiggyBank (no column): G | `app/manifest.webmanifest`, `app/app` | Port `app/manifest.webmanifest` |
| Email campaigns (15) | PiggyBank (no column): G | `f/marketing-emails`, `/admin/marketing/emails`, `/staff/marketing/emails`, mig `2520`, `2521`, emails `marketing_weekly`, `marketing_new_vehicle` | Port `f/marketing-emails`, `2520`, `2521`, `marketing_weekly`, `marketing_new_vehicle` |
| Promo codes + expiry (15) | PiggyBank (no column): G | mig `0161`, emails `renter_promo_expiry_*` | Port `0161`, `renter_promo_expiry_*` |
| My discounts (15) | PiggyBank (no column): G | mig `2423`, `/account/rewards` | Port `2423`, `/account/rewards` |
| Reviews: requests (15) | PiggyBank (no column): G | `f/reviews`, `api/jobs/reviews`, `/review/[token]`, mig `0146`, `1870`, emails `renter_review_*` | Port `f/reviews`, `api/jobs/reviews`, `/review/[token]`, `0146`, `1870`, `renter_review_*` |
| Reviews: Google sync + outside reviews (15) | PiggyBank (no column): G | `s/reviews/google.ts`, `api/google/reviews/*`, `sa/outside-reviews.ts`, `api/review-photo`, mig `2002`, `/admin/reviews`, `/staff/reviews` | Port `s/reviews/google.ts`, `api/google/reviews/*`, `sa/outside-reviews.ts` |
| Review helper for staff (15) | PiggyBank (no column): G | `sa/review-helper.ts`, `/staff/review-requests`, `/staff/review/[number]` | Port `sa/review-helper.ts`, `/staff/review-requests` |
| Event pages for marketing (15) | PiggyBank (no column): A | `/admin/marketing/events` | Port `/admin/marketing/events` |
| Request to book (16) | PiggyBank (no column): A | `/book`, `/book/[slug]`, `f/booking`, `s/request.ts`, mig `0016`, `0019`, `0130` | Concierge request: cardholder asks for a discounted service; business answers |
| Booking page (six sections) (16) | PiggyBank (no column): A | `/admin/bookings/[number]`, `f/booking-page`, `f/booking-sections` | Concierge order page in sections |
| Tax rules (16) | PiggyBank (no column): A | mig `0112`, `0175`, `0873`, `1105` | Concierge order tax rules (OPEN_QUESTIONS) |
| Wallet + calendar link (16) | PiggyBank (no column): G | `f/wallet`, `s/wallet.ts`, `app/account/bookings/[number]/wallet`, mig `0215` | Port `f/wallet`, `s/wallet.ts`, `0215` |
| Pay links (17) | PiggyBank (no column): G | `/pay/[token]`, `s/{paylink,pay-token}.ts`, mig `0260` | Crypto pay link pattern (tokenised page, confirms on chain) |
| Sign and pay on one page (17) | PiggyBank (no column): G | mig `0185`, `0750` | Accept terms and pay in one flow |
| Dev fake payments (17) | PiggyBank (no column): G | `api/dev/fake-payments`, `i/payments/fake.ts` | Fake crypto adapter for tests |
| Daily checks (20) | PiggyBank (no column): G | `/staff/checks`, mig `0006` | Port `/staff/checks` |
| Customer invoices (22) | PiggyBank (no column): G | `/admin/invoices/new`, mig `1108` | B2B licence invoices |
| Referral partners (24) | PiggyBank (no column): A | `f/referral`, `f/referral-agreement`, `/admin/referral-partners`, `app/admin/referral-partners/[id]/flyer`, `/partners/body-shops`, `/partners/tow-trucks`, mig `0164`, `2361`, `2424` | Affiliates and resellers with commission |
| Usage guard + degrade (29) | PiggyBank (no column): G | mig `0080`, `1860` | With usage guard |
| Account merge (29) | PiggyBank (no column): G | mig `0955` | With account merge |
| Retention windows as settings (3) | PiggyBank (no column): G | mig `0024_gap_fixes` (`housekeeping_hour`, `rate_limit_keep_hours`), `0060` (`visitor_events_keep_days`, `chat_keep_days`), `0118` (`visitor_sessions_keep_days`, `visitor_daily_keep_days`), `0085` (`phone_keep_months`), `0173` (`hiring_retention_months`), `0063` (`turo_email_keep_days`), `0585` (`hiring_ai_video_days`), `0022` (`form_submitted_keep_days`, `form_draft_days`), `api/jobs/purge` | Take as is; rename CarmaCars nouns. |
| Database size and usage thresholds (3) | PiggyBank (no column): G | mig `0104_audit3_fixes`, `0095_local_seo_places`, `0097`, `0320`, `0324`, `0080` (`usage_alert_max_emails`), `0043` (`notify_cap_warn_bps`), `1860` (`usage_cached_pct`), `f/usage` | Take as is; rename CarmaCars nouns. |
| Google Maps SKU caps as settings (3) | PiggyBank (no column): G | mig `0113_maps_daily_cap`, `2120_r36x_ca_addresses`, `l/forms/` | Take as is; rename CarmaCars nouns. |
| Usage guard ledger and per-service rules (0080 defaults) (3) | PiggyBank (no column): G | mig `0080_usage_guard_assistant`, `.github/workflows/usage.yml` | Take as is; rename CarmaCars nouns. |
| Usage figures for a self-hosted server (3) | PiggyBank (no column): G | mig `0194_self_hosted_usage_safeupdate` | Take as is; rename CarmaCars nouns. |
| Usage banners in money (3) | PiggyBank (no column): G | mig `0320`, `0322`, `0323` (`app.usage_money`, `app.usage_quiet`), `f/usage/cloudflare.ts` (workersInvocationsAdaptive `cpuTimeUs`), `supabase/tests/99_owner_todo_usage_noise.sql`, `60_usage_guard_assistant.sql` | Take as is; rename CarmaCars nouns. |
| Email day limit wording from settings (3) | PiggyBank (no column): G | mig `0869`, `0900`, `f/usage` (`cfEmailSentence`) | Take as is; rename CarmaCars nouns. |
| Sign-in method settings (6) | PiggyBank (no column): G | mig `0091`, `0019` (`require_staff_two_step`), `s/sign-in-settings.ts`, `/admin/settings` | Take as is; rename CarmaCars nouns. |
| API access limits (6) | PiggyBank (no column): G | mig `0562_api_access` (`api_access_enabled`, `api_calls_per_minute`), `0216` (`channel_feed_hourly_max`), `s/job-auth.ts`, `sa/api-access.ts`, `f/api-access` | Take as is; rename CarmaCars nouns. |
| Claude connector: previews then confirms (6) | PiggyBank (no column): G | mig `0732`, `f/api-access/tools.ts`, `tests/e2e/mcp-connector.spec.ts` | Take as is; rename CarmaCars nouns. |
| Self-hosted fonts, no third-party requests (8) | PiggyBank (no column): G | `web/src/app/fonts.ts`, `web/src/fonts/` | Take as is; rename CarmaCars nouns. |
| Emails carry no numbered-company name (9) | PiggyBank (no column): A | `emails/src/brand.mjs`, `emails/src/layout.mjs`, `emails/check.mjs`, mig `0023` (`notify_photo_base_url`) | Adapt to the concierge service: this brand's nouns and rules. |
| Email cap protects sign-in emails (9) | PiggyBank (no column): G | mig `0043_email_cap` (`app.auth_emails_today`, `app.outbox_defer`, `app.email_usage`, `notify_class_limits`, `notify_cap_warn_bps`), `supabase/functions/send-outbox` | Take as is; rename CarmaCars nouns. |
| Statement and invoice emails with PDFs (9) | PiggyBank (no column): G | mig `0032_pipeline_documents`, `0033_gap_close` (`app.statement_mail_due`, `app.statement_mail_release`, `app.outbox_file_refs`, `app.send_insurer_invoice_email`), `web/src/server/statement-mail.ts`, `/api/jobs/statements` | Take as is; rename CarmaCars nouns. |
| No typed days or amounts in emails (9) | PiggyBank (no column): G | mig `0051` (`app.ntf_setting_words`), `supabase/seed/0051_gen_catalogue.mjs` | Take as is; rename CarmaCars nouns. |
| Quiet-hours summary (9) | PiggyBank (no column): G | mig `0970` | Take as is; rename CarmaCars nouns. |
| AI feature switches and daily limits (11) | PiggyBank (no column): G | mig `0133_ai_budget_and_assistant_tools` (`ai_assistant_reserve_bps`, `ai_background_bps`, `ai_release_hour`), `0370` (`ai_live_bps`), `0060`, `0061`, `0032`, `0042`, `0085`, `0290`, `0560`, `s/intent-ai.ts` | Take as is; rename CarmaCars nouns. |
| AI model choice as a setting (11) | PiggyBank (no column): G | mig `0042` (`ai_vision_model`, `ai_vision_fallback_model`), `0060` (`chat_ai_model`), `0380` (`hiring_ai_transcribe_model`), `0990` (`listing_showroom_ai_model`), `2110` (`auto_reply_model`), `0080` (`assistant_claude_model`) | Take as is; rename CarmaCars nouns. |
| Vision model for notices and plates (11) | PiggyBank (no column): A | mig `0042` (`app.ai_vision_gate`, `app.ai_call_record`, `ai_vision_*`), `web/src/integrations/vision/`, `POST /api/staff/vision` | Adapt to the concierge service: this brand's nouns and rules. |
| Live chat assistant: model, tools, guardrails, budget (11) | PiggyBank (no column): G | mig `0060`, `web/src/features/chat/guardrails.ts`, `/api/chat` | Take as is; rename CarmaCars nouns. |
| Live chat assistant budget and cheaper replies (11) | PiggyBank (no column): G | mig `0370`, `0371`, `s/chat.ts`, `f/chat/{reply-path,guardrails}.ts`, suites `99_live_chat_autoclose.sql`, `85_ai_budget_assistant_tools.sql` | Take as is; rename CarmaCars nouns. |
| Live visitor staff view and one-click actions (12) | PiggyBank (no column): G | mig `0086` (`app.ops86`, `/api/staff/live`) | Take as is; rename CarmaCars nouns. |
| Comparison and 'renting vs owning' pages (13) | PiggyBank (no column): A | `app/rent-vs-own`, `f/rent-vs-own`, `f/seo`, mig `2003_r36s_page_families`, `1204`, `ch/11-11-r36-seo-growth.md` | Adapt to the concierge service: this brand's nouns and rules. |
| Vehicle pages data sources and trims (13) | PiggyBank (no column): G | mig `0097` (first written as 0092) | Take as is; rename CarmaCars nouns. |
| Vehicle page tree, tiers and switches (13) | PiggyBank (no column): G | mig `0097`, `web/src/features/vehicles/` | Take as is; rename CarmaCars nouns. |
| Arranged mechanical work on per-car pages (13) | PiggyBank (no column): G | mig `0123` | Take as is; rename CarmaCars nouns. |
| Writing kit quality gates (13) | PiggyBank (no column): A | `kit.test.ts`, `seo-audit.mjs` | Adapt to the concierge service: this brand's nouns and rules. |
| SEO page families: events, airports, tracker, rent vs own, parking (13) | PiggyBank (no column): G | mig `2003`, `2004`, `2001` | Take as is; rename CarmaCars nouns. |
| Phone-number box limits (14) | PiggyBank (no column): A | mig `0280_phone_gate`, `0490_phone_gate_four_photos` (`phone_gate_*`), `sa/phone-gate.ts`, `api/phone-gate` | Adapt to the concierge service: this brand's nouns and rules. |
| Live chat settings (14) | PiggyBank (no column): G | mig `0060` (`chat_*`), `0100` (`chat_greeting_topic_text`), `0370` (`chat_auto_close_minutes`), `2751_r43_auto_reply_after_staff` (`auto_reply_after_staff_minutes`) | Take as is; rename CarmaCars nouns. |
| When the game shows and what it never does (14) | PiggyBank (no column): A | mig `0069`, `web/src/features/games/rules.ts` | Adapt to the concierge service: this brand's nouns and rules. |
| Sample photos for cars without photos (14) | PiggyBank (no column): G | mig `0054`, `0065` | Take as is; rename CarmaCars nouns. |
| Real cars look like sample cars (page format) (14) | PiggyBank (no column): G | mig `0073_real_car_listing_format`, `0074_car_seo_unique`, `web/src/app/cars/[slug]/page.tsx` | Take as is; rename CarmaCars nouns. |
| Studio stand-in images for real cars (14) | PiggyBank (no column): G | mig `0073`, `web/src/features/listing/worker.ts` | Take as is; rename CarmaCars nouns. |
| Address lookup fills the parts in admin forms and abroad (14) | PiggyBank (no column): G | `address-parts.ts`, `api/address`, `api/address/place`, `address-autofill.spec.ts` (17 fields) | Take as is; rename CarmaCars nouns. |
| Car card photo hover and swipe (14) | PiggyBank (no column): G | `l/card-photos.ts`, `Effects`, `.car-card__deck`, `tests/e2e/card-photos.spec.ts` | Take as is; rename CarmaCars nouns. |
| Customer reviews added from outside, with ratings on pages (14) | PiggyBank (no column): G | mig `2002` | Take as is; rename CarmaCars nouns. |
| Marketing photo scenes (15) | PiggyBank (no column): A | `f/marketing-photos`, `s/marketing-photos.ts`, `api/marketing-photos/[vehicle]`, mig `1053`, `2100` | Adapt to the concierge service: this brand's nouns and rules. |
| Marketing email schedule and volume (15) | PiggyBank (no column): G | mig `2520_r41_marketing_everyone` (`marketing_weekly_dow`, `_hour`, `_cars`, `marketing_new_vehicle_enabled`, `marketing_auto_volume`, `marketing_transactional_reserve`), `2560`, `2570`, emails `marketing_weekly`, `marketing_new_vehicle`, `api/unsubscribe`, `/admin/marketing/emails` | Take as is; rename CarmaCars nouns. |
| Review programme settings (15) | PiggyBank (no column): G | mig `0146_review_requests` (`review_*`), `0061` (`google_review_delay_days`), `1870_r35gaps4_review_preask`, emails `renter_review_ask`, `renter_review_reminder`, `renter_review_final`, `renter_review_preask`, `renter_trip_checkin`, `renter_google_review_request` | Take as is; rename CarmaCars nouns. |
| Photo scenes for marketing copies (15) | PiggyBank (no column): A | mig `1053_r35s2_marketing_scenes` (`marketing_scenes`, `vehicle_marketing_photos`, `listing_jobs` kind `marketing_photo`), `api/marketing-photos/[vehicle]`, `s/marketing-photos.ts` | Adapt to the concierge service: this brand's nouns and rules. |
| Google review request email (15) | PiggyBank (no column): G | mig `0061`, email `renter_google_review_request` | Take as is; rename CarmaCars nouns. |
| Promo code end dates and reminders (15) | PiggyBank (no column): G | mig `0161_promo_code_expiry` (`promo_reminders`, `app.promo_reminders_run`, `app.promo_code_problem`, `public.server_my_promo_codes`), suite `99_promo_expiry.sql` | Take as is; rename CarmaCars nouns. |
| Calendar link in the confirmation email and Apple Wallet pass (15) | PiggyBank (no column): G | mig `0215_booking_calendar_wallet`, `f/wallet/pkpass.ts`, `f/portal/booking-ics.ts`, `api/booking-ics/[token]` | Take as is; rename CarmaCars nouns. |
| Unverified requests (16) | PiggyBank (no column): A | mig `2300` | Adapt to the concierge service: this brand's nouns and rules. |
| Calendar (Admin/staff) (16) | PiggyBank (no column): A | `/admin/calendar`, `/staff/calendar`, `f/calendar` | Adapt to the concierge service: this brand's nouns and rules. |
| Calendar sync (iCal) (16) | PiggyBank (no column): A | `supabase/functions/calendar-sync`, `/admin/calendar-sync`, `api/ical/[token]`, mig `0062`, email `staff_calendar_feed_failing`, `staff_calendar_conflict` | Adapt to the concierge service: this brand's nouns and rules. |
| Change requests and proposals (16) | PiggyBank (no column): A | `/account/bookings/[number]/change`, `s/portal/change.ts`, mig `0040`, `0502`, emails `renter_change_*` | Adapt to the concierge service: this brand's nouns and rules. |
| Edit dates, same rate (16) | PiggyBank (no column): A | mig `1066`, `1200`, `2370` | Adapt to the concierge service: this brand's nouns and rules. |
| Change the item (16) | PiggyBank (no column): A | mig `0910`, `1500` | Adapt to the concierge service: this brand's nouns and rules. |
| Pricing: rate cards + overrides (16) | PiggyBank (no column): A | mig `0003`, `0271`, `/admin/vehicles/bulk-rates`, `f/rates` | Adapt to the concierge service: this brand's nouns and rules. |
| Lead-time pricing (16) | PiggyBank (no column): A | mig `0360` | Adapt to the concierge service: this brand's nouns and rules. |
| Add-ons (16) | PiggyBank (no column): A | `f/addons`, `/staff/addons`, `/account/bookings/[number]/addons/pay`, mig `0066`, `1109` | Adapt to the concierge service: this brand's nouns and rules. |
| Delivery priced by distance (16) | PiggyBank (no column): A | `f/delivery`, `l/delivery.ts`, mig `1403`, `1701` | Adapt to the concierge service: this brand's nouns and rules. |
| Turnaround and cleaning blocks (16) | PiggyBank (no column): A | mig `0040_operations_gaps` (`turnaround_block_enabled`, `turnaround_block_minutes`), `0062` (`calendar_export_turnaround`) | Adapt to the concierge service: this brand's nouns and rules. |
| Late return is a staff choice (16) | PiggyBank (no column): A | mig `2710_r42_handover_late`, `0480` (`late_fee_hourly_*`), `0130` (`booking_return_auto_charges`), `ch/11-12-r42-handover.md` | Adapt to the concierge service: this brand's nouns and rules. |
| Offer lifetime and reminders (16) | PiggyBank (no column): G | mig `0016_request_to_book` (`offer_expiry_hours`), `0018` (`notify_offer_reminder_hours`, `notify_offer_halfway_below_hours`), `0064` (`stale_request_expire`, `stale_request_email_renter`), `0569`, `0741` | Take as is; rename CarmaCars nouns. |
| Recovery emails (abandoned steps) (16) | PiggyBank (no column): G | mig `0062` (`recovery_emails_enabled`, `recovery_request_hours`, `recovery_offer_hours`, `recovery_pay_minutes`, `recovery_change_hours`, `recovery_second_hours`, `recovery_max_emails`, `recovery_send_from_hour`, `recovery_send_until_hour`), emails `renter_recovery_request`, `_offer`, `_pay`, `_change` | Take as is; rename CarmaCars nouns. |
| Request that fails is kept (16) | PiggyBank (no column): G | mig `2670_r42_request_failures` (`app.request_refusal`, `booking_request_failures`, `server_booking_request_failed`, `server_request_failures`), `2672`, `ch/11-12-r42-request-failures.md` | Take as is; rename CarmaCars nouns. |
| Price and policy defaults (16) | PiggyBank (no column): A | mig `0271_weekend_above_daily` (`weekend_premium_bps`), `0079` (`cancel_refund_*`), `0241` (`non_refundable_min_days`), `0058` (`custom_price_max_discount_bps`), `0064` (`default_km_allowance_per_day`), `0161` (`promo_default_valid_days`), `0230` (`card_types_accepted`), `1304` (`instant_book_repeat_enabled`, `instant_book_min_rentals`), `2430` | Adapt to the concierge service: this brand's nouns and rules. |
| Calendar sync settings (16) | PiggyBank (no column): A | mig `0062` (`calendar_sync_enabled`, `calendar_sync_minutes`, `calendar_feed_alert_failures`), edge `calendar-sync`, `api/ical`, emails `staff_calendar_conflict`, `staff_calendar_feed_failing` | Adapt to the concierge service: this brand's nouns and rules. |
| Expired offer closes the request, staff can reopen (16) | PiggyBank (no column): G | mig `0016_request_to_book` (`offer_expiry_hours` 24, `app.job_offers_expire`), `0025_owner_answers` (`app.expire_offers`, `app.reopen_expired_request`) | Take as is; rename CarmaCars nouns. |
| Promo codes (rules) (16) | PiggyBank (no column): G | mig `0016` (`promo_codes`, `promo_redemptions`, `app.promo_code_problem`, `app.apply_promo_code`, `app.remove_promo_code`, `app.promo_discount_cents`, charge types `promo_discount`, `staff_discount`) | Take as is; rename CarmaCars nouns. |
| Reviews (submission rules) (16) | PiggyBank (no column): G | mig `0016` (`reviews`, `app.submit_review`, `app.public_reviews`, `app.guard_review`) | Take as is; rename CarmaCars nouns. |
| Booking numbers and permission rules for the flow (16) | PiggyBank (no column): G | mig `0016` (`booking_number_seq`, RLS on the seven new tables, `renter_bookings`/`owner_bookings` views) | Take as is; rename CarmaCars nouns. |
| Request rate limits (16) | PiggyBank (no column): G | mig `0019` (`app.rate_limit`, `app.request_ip`, `app.public_rate_check`) | Take as is; rename CarmaCars nouns. |
| Quote and availability search (16) | PiggyBank (no column): A | mig `0019` (`app.price_quote`, `app.quote_booking`, `app.search_available`, `app.age_band`), `public` wrappers `quote_booking`, `search_available` | Adapt to the concierge service: this brand's nouns and rules. |
| Browser vs server action split (16) | PiggyBank (no column): G | mig `0019` section 1, `supabase/tests/04_rls.sql` | Take as is; rename CarmaCars nouns. |
| Confirmation under a vehicle lock (16) | PiggyBank (no column): G | mig `0019` (`app.record_booking_payment`, `app.confirm_unpaid_booking`, `app.booking_payment_capture_failed`, `webhook_events`) | Take as is; rename CarmaCars nouns. |
| Questions from staff on a request (16) | PiggyBank (no column): A | mig `0019` (`booking_info_requests`, `app.ask_booking_info`, `app.reply_booking_info`, `app.close_booking_info`) | Adapt to the concierge service: this brand's nouns and rules. |
| One task per event (merged design) (16) | PiggyBank (no column): G | `ch/0019_0020_integration.md`, mig `0019`, `0020` | Take as is; rename CarmaCars nouns. |
| Timing answers as defaults (16) | PiggyBank (no column): A | mig `0025` (`booking_min_notice_minutes`, `turnaround_buffer_minutes`, `take_deposit_lead_minutes`, `app.add_opening_minutes`) | Adapt to the concierge service: this brand's nouns and rules. |
| Review request hold on problem bookings (16) | PiggyBank (no column): G | mig `0025` (`review_request_decisions`, `app.booking_review_problems`, `app.decide_review_request`, trigger `marketing_sends_review_guard`) | Take as is; rename CarmaCars nouns. |
| Earlier requests attach on verified email (16) | PiggyBank (no column): G | mig `0040` (`app.account_email_verified`, `account_links`) | Take as is; rename CarmaCars nouns. |
| Hand-added rentals await signature (16) | PiggyBank (no column): A | mig `0051`, `0053` (`app.booking_awaiting_signature`, `bookings_awaiting_signature_guard`) | Adapt to the concierge service: this brand's nouns and rules. |
| Add-ons catalogue (rules) (16) | PiggyBank (no column): A | mig `0066_add_ons` (`addons`, `app.addons_resolve`, `booking_addons`, `booking_line_items.booking_addon_id`) | Adapt to the concierge service: this brand's nouns and rules. |
| Recovery email rules (consent, stops, quiet) (16) | PiggyBank (no column): A | mig `0062` (`recovery_emails`, `app.job_booking_recovery`) | Adapt to the concierge service: this brand's nouns and rules. |
| Pickup fee default (16) | PiggyBank (no column): G | mig `0079` | Take as is; rename CarmaCars nouns. |
| Listing gates relaxed (no roadblocks) (16) | PiggyBank (no column): G | mig `0070_listing_no_roadblocks` | Take as is; rename CarmaCars nouns. |
| Proof of coverage by option (16) | PiggyBank (no column): G | mig `0071_coverage_proof` | Take as is; rename CarmaCars nouns. |
| Draft autosave and Unfinished rentals (16) | PiggyBank (no column): G | mig `0148_long_rentals_2` (`rental_drafts`), door `ops_read drafts/draft_get`, `ops_do draft_save/draft_close` | Take as is; rename CarmaCars nouns. |
| Merge duplicate renters (16) | PiggyBank (no column): G | mig `0148`, door `ops_read renter_duplicates`, `ops_do renter_merge` | Take as is; rename CarmaCars nouns. |
| Offer sign-in link for unconfirmed renters (16) | PiggyBank (no column): G | mig `0148` (`app.offer_continue_link`, 0090 link) | Take as is; rename CarmaCars nouns. |
| Request claim ("I'm answering this") (16) | PiggyBank (no column): A | mig `0177_one_offer_per_request` (`request_claims`, `app.request_answer_guard`), `f/offers/claim.ts`, suite `99_offer_claims.sql` | Adapt to the concierge service: this brand's nouns and rules. |
| One answer enforced in the database (16) | PiggyBank (no column): G | mig `0177` | Take as is; rename CarmaCars nouns. |
| Sales wait before answering (16) | PiggyBank (no column): A | mig `0177`, Program settings > Booking requests and offers | Adapt to the concierge service: this brand's nouns and rules. |
| Why the answer buttons are off (16) | PiggyBank (no column): A | `ch/2026-10-28-sales-request-answer`, `f/offers/claim.test.ts`, e2e `sales-request-offer.spec.ts` | Adapt to the concierge service: this brand's nouns and rules. |
| Sales opens a booking waiting for payment (16) | PiggyBank (no column): A | mig `0184_sales_sees_pending_payment` | Adapt to the concierge service: this brand's nouns and rules. |
| Staff assistant tax-included arguments (16) | PiggyBank (no column): A | `f/assistant`, `ch/2026-10-27-tax-included-prices` | Adapt to the concierge service: this brand's nouns and rules. |
| Cars filters make, model, colour (16) | PiggyBank (no column): A | `ch/2026-10-31-hiring-calls-and-fleet-filters` | Adapt to the concierge service: this brand's nouns and rules. |
| Review screen mode conversion fix (16) | PiggyBank (no column): A | `f/sales/taxIncluded.ts` (`convertBoxes`), `f/admin/BookingReview.tsx`, e2e `release-21b.spec.ts` | Adapt to the concierge service: this brand's nouns and rules. |
| Short-notice and ahead-of-time price interplay with the weekend rule (16) | PiggyBank (no column): A | mig `0360`, `0271` | Adapt to the concierge service: this brand's nouns and rules. |
| Duplicate expired requests are archived (16) | PiggyBank (no column): G | mig `0780` | Take as is; rename CarmaCars nouns. |
| Filter chips and Requests numbers (16) | PiggyBank (no column): G | `ListFilters`, `chipHref`, mig `0741` | Take as is; rename CarmaCars nouns. |
| Replaced by / Replaces notes (16) | PiggyBank (no column): G | mig `0810` | Take as is; rename CarmaCars nouns. |
| Pay again and Apple Pay note (17) | PiggyBank (no column): G | `s/pay-token.ts`, `s/pay-card.ts`, `ch/10-31-pay-again-after-refusal.md`, `ch/10-31-apply-pay-note.md`, `ch/11-04-pay-link-confirms.md` | Take as is; rename CarmaCars nouns. |
| Paid before signing (rules) (17) | PiggyBank (no column): G | mig `0185_paid_before_signing` | Take as is; rename CarmaCars nouns. |
| Staff pay links take the booking's cards (17) | PiggyBank (no column): G | mig `0213`, `s/pay-card.ts` | Take as is; rename CarmaCars nouns. |
| Pay link paid in full confirms the booking (17) | PiggyBank (no column): G | mig `0260` | Take as is; rename CarmaCars nouns. |
| Charge the renter and deposit reasons (17) | PiggyBank (no column): G | mig `0750`, `f/booking-page/BookingPage.tsx`, `f/money/charge-reasons` | Take as is; rename CarmaCars nouns. |
| Expired deposit holds (17) | PiggyBank (no column): G | mig `0750` | Take as is; rename CarmaCars nouns. |
| Supplier fee invoices (22) | PiggyBank (no column): A | `f/owner-billing`, `/owner/invoices`, `/admin/invoices`, mig `0007`, `0067`, `0077`, `0874`, emails `owner_invoice_*`, `owner_fee_invoice`, `owner_in_arrears` | Adapt to the concierge service: this brand's nouns and rules. |
| Partner widget and feed (24) | PiggyBank (no column): A | `web/src/app/partner-feed`, `partner-widget`, `feed-key.ts`, `widget.ts`, `csp.ts` ; earlier: `app/partner-widget/[partner]`, `app/partner-feed/[partner]`, `s/partner-feed.ts` | Adapt to the concierge service: this brand's nouns and rules. |
| Partner CRM link: sync job (24) | PiggyBank (no column): A | `api/jobs/partner-crm`, `ghl.ts`, `sync.ts`, `fake-ghl.ts`, `custom-worker.ts`, `cron-gate.ts` | Adapt to the concierge service: this brand's nouns and rules. |
| Referral partner sign-up, link and attribution (24) | PiggyBank (no column): A | mig `0164_referral_partners` (`referral_partners`, `app.resolve_referrer`, `public.server_referral_partner_signup`), `/admin/referral-partners/<id>/flyer` | Adapt to the concierge service: this brand's nouns and rules. |
| Referral partner kickback ledger (24) | PiggyBank (no column): A | mig `0164`, `referral_partner_payouts`, Admin tabs Partners / Kickbacks / Payments made | Adapt to the concierge service: this brand's nouns and rules. |
| RentalCoverage affiliate link (24) | PiggyBank (no column): A | mig `0164`, `/go/coverage`, Admin > Settings > RentalCoverage affiliate | Adapt to the concierge service: this brand's nouns and rules. |
| Partner fleet on our own pricing (listed rates, discount, kickback) (24) | PiggyBank (no column): A | mig `0361`, `0362`, `f/partner/agreement.ts`, `f/rates/lead-time.ts`, suite `99_lead_time_partner_pricing.sql` | Adapt to the concierge service: this brand's nouns and rules. |
| Referral links between owners (24) | PiggyBank (no column): A | mig `0543`, `0640`, `docs/source/v2_referral_override.md` | Adapt to the concierge service: this brand's nouns and rules. |

### Rows in R4

| Inventory row (section) | Mark | CarmaCars files to open | What to build or change here |
|---|---|---|---|
| Audits as records (2) | PiggyBank (no column): G | `docs/audit/`, mig `0034_audit_fixes`, `0035_launch_audit`, `0079_audit_fixes`, `0104_audit3_fixes` | Security and launch audit as a doc, fixes as a migration |
| Self-heal that learns (3) | PiggyBank (no column): G | `wf/self-heal.yml`, `.github/self-heal/{heal.mjs,runbook.json}`, `l/self-heal/decide.ts`, `docs/runbook-outage.md` | Own copy of the runbook and `heal.mjs` (no hub) |
| CPU and storage trimming (3) | PiggyBank (no column): G | mig `0076_cpu_and_storage`, `docs/sql/2026-10-21-audit-compaction.sql` | Audit-log compaction once volume exists |
| Data retention purge (4) | PiggyBank (no column): A | `api/jobs/purge`, mig `0071_coverage_proof`, `0121_retention_auto_services` | Purge job in the tick with this business's retention rules |
| Security audit release (5) | PiggyBank (no column): G | mig `1600_r35sec_hardening`, `ch/11-11-r35-security-audit.md` | Run the `1600_r35sec_hardening` checklist against this repo |
| Native app links (6) | PiggyBank (no column): G | `api/app-links/{apple,android}` | Ships in R2A with the apps |
| Guide/guides links in emails (9) | PiggyBank (no column): A | mig `0681_licence_link_emails` | Port `0681` pattern |
| Staff assistant (floating) (11) | PiggyBank (no column): A | `f/assistant`, `s/assistant.ts`, `api/staff/assistant`, mig `0080`, `0133`, `0810` | Port `f/assistant`, `s/assistant.ts`; change cards for this business's actions |
| AI interview scoring (11) | PiggyBank (no column): G | `s/interviews.ts`, `api/careers/interview/[token]`, mig `0380`, `0585`, `2590`, `2672`, `2680`, `2695` | Own hiring only if staff are hired for this brand |
| AI social video (11) | PiggyBank (no column): G | `f/social/video.ts`, `api/social/video`, mig `2210` | Port `f/social/video.ts`, `2210` |
| AI guide rewrite (11) | PiggyBank (no column): G | `api/jobs/guide-rewrite` | With guides |
| Risk-style flags (existing) (12) | PiggyBank (no column): A | `f/licence/LicenceChecks.tsx`, mig `2300`, `0230`, `0155`, `0040`, `0441` | One risk panel per person (new, inventory 30) |
| Sales leaderboard and KPI scorecards (what exists) (12) | PiggyBank (no column): G | see section 20 | Sales leaderboard from the sales dashboard only; no staff points, badges or challenges (not wanted). |
| Search terms x places (programmatic) (13) | PiggyBank (no column): A | `f/places`, `/car-rental/[slug]/[place]`, mig `0095`, `0098`, `0115`, `0522`, `1102`, `2402` | Pages by use case and country (where the card is offered) |
| Languages (18) (13) | PiggyBank (no column): A | `/[lang]/*`, `f/i18n`, `web/scripts/seo-i18n.mjs`, `wf/seo-i18n.yml`, mig `2004`, `2302` | Port `/[lang]/*`, `f/i18n`, `seo-i18n.mjs`, `2004`, `2302` |
| Discount games (customer) (14) | PiggyBank (no column): A | `f/games`, `api/games`, mig `0069`, `0081`, `0100`, `0101`, `0170`, `0171`, `0172`, `0176`, `0353`, emails `renter_game_code*`, `/staff/game-leads` | Prize game for email capture Defaults per `0081`: first game after 1 car page or 15 seconds; the 14-day dismissed wait is gone (`game_dismiss_days` keeps the drawn prize 14 days). |
| Referral/partner links (14) | PiggyBank (no column): G | `app/r/[code]`, `app/p/[code]/[slug]` | Port `app/r/[code]`, `app/p/[code]/[slug]` |
| Guides on the public site (14) | PiggyBank (no column): G | `/guides`, `/guides/[slug]` | Port `/guides`, `/guides/[slug]` with `kit/guides` |
| Social scheduler (15) | PiggyBank (no column): G | `f/social/SocialQueue.tsx`, `/admin/marketing/social`, `/admin/settings/meta-publishing`, `i/meta.ts`, mig `2220` | Port `f/social/SocialQueue.tsx`, `2220`, `i/meta.ts` |
| Short social video (15) | PiggyBank (no column): G | `f/social/ShortVideo.tsx`, mig `2210` | Port `f/social/ShortVideo.tsx` |
| Advertising automation (15) | PiggyBank (no column): A | `f/ads`, `s/ads.ts`, `api/jobs/ads`, `/admin/marketing/ads`, `/admin/marketing/recruit`, mig `0167`, email `owner_recruit_outreach` | Port `f/ads`, `s/ads.ts`, `0167` |
| Marketplace/directory sign-ups (15) | PiggyBank (no column): A | `/admin/marketing/listings` | Port `/admin/marketing/listings` |
| Rewards (loyalty) (15) | PiggyBank (no column): A | `f/rewards`, `sa/rewards.ts`, `/admin/settings/rewards`, `app/account/rewards/follow/[platform]`, mig `0214`, `1305`, `2421`, email `renter_rewards_expiring` | Port `f/rewards`, `sa/rewards.ts`, `0214`, `1305`, `2421` |
| Staff agreements auto (18) | PiggyBank (no column): G | `f/person-agreements`, `s/staff-agreement-auto.ts`, `web/scripts/gen-person-agreements.mjs`, mig `1060`, `2470`, `docs/source/va_agreement.md` | Own copy only if staff are hired |
| Drive photo import (21) | PiggyBank (no column): G | `s/drive-import.ts`, `api/jobs/drive-import`, `/admin/vehicles/import-photos`, mig `0760` | Port `s/drive-import.ts`, `0760` |
| Company monthly statement (22) | PiggyBank (no column): G | `/admin/reports`, `/admin/money`, mig `0037`, `docs/source/owner_billing_spec.md` | Port `/admin/reports`, `/admin/money` |
| Expenses (22) | PiggyBank (no column): G | `/admin/expenses` | Port `/admin/expenses` |
| Partner invoices (22) | PiggyBank (no column): A | `f/partner-invoices`, `api/partner-invoice/[token]`, `api/staff/partner-invoice`, mig `0547`, email `partner_invoice` | Port `f/partner-invoices`, `0547`, `partner_invoice` |
| Channel partners (distribution) (24) | PiggyBank (no column): A | `f/channel`, `/admin/settings/partners` | B2B licensees with API keys (white-label) |
| Role KPIs + scorecards (25) | PiggyBank (no column): A | `f/kpis`, `/admin/kpis`, `/staff/scorecard`, `/admin/staff/[id]/scorecard`, mig `1504` | Port `f/kpis`, `1504` with this business's KPIs |
| Commissions (25) | PiggyBank (no column): A | `/admin/money/commissions`, `/staff/my-sales`, mig `0058`, `0059`, `0340`, `1109`, `2330`, emails `staff_commission_*` | Port `/admin/money/commissions`, `0058`, `0059`, `2330` |
| "Stuck?" help (26) | PiggyBank (no column): G | `f/help`, `api/help`, mig `0510` | Port `f/help`, `0510` |
| User guides that update themselves (26) | PiggyBank (no column): G | `f/guides`, `s/guides.ts`, `docs/guides/{content,src,pdf,portal-facts.md}`, `web/scripts/{guide-*,guides-pdf,seed-guides,portal-facts}.mjs`, `wf/guides.yml`, `guides-pdf.yml`, `api/jobs/guide-*`, `app/guide-pdf/[portal]`, `/admin/settings/guides`, mig `0044`, `0049`, `0050`, `0055`, `0059`, `0168` | Port `f/guides`, `s/guides.ts`, guide scripts; `kit/guides` renderer |
| Self-heal runbook signatures (29) | PiggyBank (no column): G | `.github/self-heal/{runbook.json,heal.mjs}`, `l/self-heal/decide.ts`, `wf/self-heal.yml` | Own runbook |
| AI image editing (11) | PiggyBank (no column): A | `i/photos/{gemini,cloudflare,local}.ts`, mig `0990`, `2100`, `2200`, `2400`, `2690` | Adapt to the concierge service: this brand's nouns and rules. |
| Short social video details and post scheduler (11) | PiggyBank (no column): G | mig `2210`, `2220` | Take as is; rename CarmaCars nouns. |
| Typed prices and price flags (12) | PiggyBank (no column): G | mig `0058` | Take as is; rename CarmaCars nouns. |
| Place pages mechanics (13) | PiggyBank (no column): G | mig `0095`, `web/src/features/places/` | Take as is; rename CarmaCars nouns. |
| Place request leads (13) | PiggyBank (no column): G | mig `0095` | Take as is; rename CarmaCars nouns. |
| Extra rental search terms (13) | PiggyBank (no column): G | mig `0098` | Take as is; rename CarmaCars nouns. |
| Programmatic page counts and sitemap limits (13) | PiggyBank (no column): A | sitemap routes, `app.vpage_terms`, mig 0095, 0097, 0115, 0121, 0123 | Adapt to the concierge service: this brand's nouns and rules. |
| 01 Motors comparison pages (13) | PiggyBank (no column): G | mig `1102`, `app.vpage_terms` | Take as is; rename CarmaCars nouns. |
| Turo-search landing pages (13) | PiggyBank (no column): G | mig `2003` | Take as is; rename CarmaCars nouns. |
| Discount game settings (14) | PiggyBank (no column): G | mig `0069_discount_games` (`game_*`), `0081`, `0094`, `0172`, `0176`, `0353`, `f/games` | Take as is; rename CarmaCars nouns. |
| Game prizes, draw and code rules (14) | PiggyBank (no column): A | mig `0069_discount_games` (`game_prizes`, `game_claims`, `game_plays`) | Adapt to the concierge service: this brand's nouns and rules. |
| Game claim lead, task, emails, retention (14) | PiggyBank (no column): A | mig `0069`, `/admin/leads`, `/va/game-leads`, `/admin/settings/discount-games` | Adapt to the concierge service: this brand's nouns and rules. |
| Card pack game, rare prizes and the prize table (14) | PiggyBank (no column): A | mig `0081` | Adapt to the concierge service: this brand's nouns and rules. |
| Saved game prize pops up once a visit (14) | PiggyBank (no column): A | mig `0176_games_repop_play_again`, `f/games/{rules,GameGate,GamePopup}`, `games.css` | Adapt to the concierge service: this brand's nouns and rules. |
| Play again keeps the better prize (14) | PiggyBank (no column): A | mig `0176` (`app.game_start_core`, `app.game_prize_value`, `app.game_keep_better`, `app.server_game_claim` refuses a closed play `kept_other`) | Adapt to the concierge service: this brand's nouns and rules. |
| Discount game visit rules and Preview (14) | PiggyBank (no column): A | mig `0353`/`0100` settings, `f/games/rules.ts`, e2e `games-0100.spec.ts`, `games-preview.spec.ts` | Adapt to the concierge service: this brand's nouns and rules. |
| Canadian address database (14) | PiggyBank (no column): G | mig `2120`, `integrations/maps/address-book.ts` | Take as is; rename CarmaCars nouns. |
| Facebook Marketplace kits (15) | PiggyBank (no column): A | `f/marketplace`, `s/marketplace-zip.ts`, `/admin/marketing/marketplace`, `/staff/marketplace`, mig `0410`, `0510`, `docs/runbooks/marketplace.md` | Adapt to the concierge service: this brand's nouns and rules. |
| Listing channels (15) | PiggyBank (no column): A | `/admin/marketing/channels`, `api/feeds/[token]`, mig `0216` | Adapt to the concierge service: this brand's nouns and rules. |
| Supplier pipeline (recruitment) (15) | PiggyBank (no column): A | `f/owner-pipeline`, `/admin/marketing/owner-pipeline`, mig `0217`, `0344` | Adapt to the concierge service: this brand's nouns and rules. |
| Investor video (15) | PiggyBank (no column): A | `docs/investor-video/script.md`, `.github/workflows/investor-video.yml` ; earlier: `web/scripts/investor-video/`, `wf/investor-video.yml`, `docs/investor-video/` | Adapt to the concierge service: this brand's nouns and rules. |
| Marketplace posting settings (15) | PiggyBank (no column): A | mig `0410_marketplace_kits` (`marketplace_posts_per_day`, `marketplace_renew_days`, `marketplace_location`), `0510` (`marketplace_max_live_per_car`, `marketplace_listing_days`), `1053`, `ch/11-06-marketplace-kits.md` | Adapt to the concierge service: this brand's nouns and rules. |
| Social video and post settings (15) | PiggyBank (no column): G | mig `2210_r36b_social_video` (`social_video_*`), `2220`, `0167` (`ads_rate_change_bps`, `ads_social_drafts_enabled`), `f/social` | Take as is; rename CarmaCars nouns. |
| Retire and delete a car (21) | PiggyBank (no column): G | mig `0046` | Take as is; rename CarmaCars nouns. |
| Simple signing packages (21) | PiggyBank (no column): G | mig `0049_simple_signing_guide_upkeep` (`signing_packages`, `signing_package_documents`), `web/src/features/person-agreements/model.ts` | Take as is; rename CarmaCars nouns. |
| Staff home address (required) (21) | PiggyBank (no column): G | mig `0059` (`app.staff_home_address_save`, `home_address_save`), `/va/profile` | Take as is; rename CarmaCars nouns. |
| Why a car is not on the site yet (21) | PiggyBank (no column): G | mig `0065` | Take as is; rename CarmaCars nouns. |
| VIN-first entry and decode fallback (21) | PiggyBank (no column): G | mig `0082_vin_first_entry`, `web/src/features/vin/` | Take as is; rename CarmaCars nouns. |
| Class inference rules (21) | PiggyBank (no column): G | mig `0082`, `0165` | Take as is; rename CarmaCars nouns. |
| After a car is added (hook) and colour reading (21) | PiggyBank (no column): G | mig `0082` | Take as is; rename CarmaCars nouns. |
| Trim lists, gearbox and seats confirmation (21) | PiggyBank (no column): G | mig `0094` release 3, `web/src/features/vin/vin.ts` | Take as is; rename CarmaCars nouns. |
| VIN by barcode or photo (21) | PiggyBank (no column): G | mig `0560`, `f/vin/{VinScan.tsx,vin-read.ts}`, `/api/vin/read`, `public/vendor/zxing-wasm-3.1.6` | Take as is; rename CarmaCars nouns. |
| Raise a car's fees before signing needs a reason (21) | PiggyBank (no column): G | `f/owner-billing/CarTerms.tsx`, `app.car_terms_change` | Take as is; rename CarmaCars nouns. |
| Photos made in the Worker, not the image service (21) | PiggyBank (no column): G | mig `1050`, `f/listing/worker.ts`, `i/photos/local.ts` | Take as is; rename CarmaCars nouns. |
| Make the missing angle (21) | PiggyBank (no column): G | mig `2200` | Take as is; rename CarmaCars nouns. |
| Listing's first photo: plain, model or flyer (21) | PiggyBank (no column): G | mig `2100` | Take as is; rename CarmaCars nouns. |
| Supplier statements (22) | PiggyBank (no column): A | `s/statement-mail.ts`, `/owner/statements`, `/admin/statements`, `api/jobs/statements`, mig `0007`, `0039`, `0281`, `1155`, `1702`, emails `owner_statement_ready`, `staff_statements_ready_for_approval` | Adapt to the concierge service: this brand's nouns and rules. |
| Automatic monthly debit (PAD) (22) | PiggyBank (no column): A | `supabase/functions/owner-debit`, `/admin/debits`, mig `0037`, `0038`, `0056`, `0204`, `0584`, `0871`, emails `owner_debit_*`, `owner_pad_confirmed`, `staff_owner_debit_*` | Adapt to the concierge service: this brand's nouns and rules. |
| Owner debit schedule (22) | PiggyBank (no column): A | mig `0037_owner_debit` (`owner_debit_*`, `owner_statement_email_day`, `company_statement_email_day`), `0021` (`company_statement_draft_days_before_payout`), `0067` (`owner_invoice_due_days`), `0018` (`notify_statements_reminder_day`, `notify_statements_reminder_time`), `0022` (`fee_change_notice_days`), `0900` (`owner_void_hold_minutes`, `owner_void_next_day_hour`), edge `owner-debit` | Adapt to the concierge service: this brand's nouns and rules. |
| Insurer invoice due chase (22) | PiggyBank (no column): A | mig `0018` (`notify_insurer_due_days`, `notify_insurer_repeat_days`, `notify_insurer_admin_days`), `0020` (`insurer_terms_days`), email `staff_insurer_invoice_due` | Adapt to the concierge service: this brand's nouns and rules. |
| Toll and ticket handling windows (22) | PiggyBank (no column): A | mig `0021_tolls_statements` (`toll_*`), `0042` (`toll_read_min_confidence`, `toll_read_auto_charge`, `toll_read_max_pages`), emails `staff_toll_ticket_logged`, `staff_toll_ticket_unmatched`, `renter_named_to_authority`, `owner_toll_ticket` | Adapt to the concierge service: this brand's nouns and rules. |
| Post-rental charge assessment (22) | PiggyBank (no column): A | mig `0020` (`app.assess_check_in`, `app.return_findings`, `app.set_assessed_line`, `fee_types`) | Adapt to the concierge service: this brand's nouns and rules. |
| Check-out statement, deposit settlement and closing (22) | PiggyBank (no column): A | mig `0020` (`app.issue_booking_statement`, `app.settle_deposit`, `app.post_rental_payment_result`, `renter_statement_number_seq`, `deposit_holdback_days`, `statement_interest_days`) | Adapt to the concierge service: this brand's nouns and rules. |
| Company statement draft job, expenses, chart of accounts, exports (22) | PiggyBank (no column): G | mig `0021` (`company_expenses`, `company_expense_categories`, `gl_accounts`, `gl_account_map`, `app.company_statement_csv`, `app.owner_statement_csv`, `app.company_ledger_csv`, `app.job_company_statement_draft`) | Take as is; rename CarmaCars nouns. |
| Owner debit mechanics (22) | PiggyBank (no column): A | mig `0037_owner_debit` (`owner_debit_enabled`, `billing_day` 15, `owner_debit_notice_days` 10, `owner_debit_retry_gap_days`, `owner_debit_run_hour` 6, `app.job_owner_debit_notices`, `app.owner_debit_claim`, `app.owner_debit_result`, `app.owner_debit_fail`, `app.owner_mandate_inactive`), edge `owner-debit`, crons `carmacars-owner-debit`, `carmacars-owner-debit-notices`, `/admin/debits` | Adapt to the concierge service: this brand's nouns and rules. |
| Test owners and test-notice routing (22) | PiggyBank (no column): G | mig `0037`, `0038` (`owners.is_test`) | Take as is; rename CarmaCars nouns. |
| Company statement sections and PDFs (22) | PiggyBank (no column): G | mig `0037` (`company_statements.sections`, `app.outbox_attachments`), `/admin/reports` | Take as is; rename CarmaCars nouns. |
| PAD confirmation email (22) | PiggyBank (no column): A | mig `0051` | Adapt to the concierge service: this brand's nouns and rules. |
| Cancellation refund tiers as settings (22) | PiggyBank (no column): G | mig `0079` | Take as is; rename CarmaCars nouns. |
| Card forms opened log (22) | PiggyBank (no column): G | mig `0079` | Take as is; rename CarmaCars nouns. |
| Protection Plan default prices (22) | PiggyBank (no column): A | mig `0079` | Adapt to the concierge service: this brand's nouns and rules. |
| Company model forecast engine and actuals job (22) | PiggyBank (no column): A | mig `0420`, `0421`, `f/finance-model/engine.ts`, `l/xlsx.ts`, `l/zip.ts`, `/admin/money/model`, suite `99_investor_model.sql` | Adapt to the concierge service: this brand's nouns and rules. |
| Owner-brought-in commission accrual (22) | PiggyBank (no column): A | mig `0340`, `app.booking_staff_commission_cents`, `f/sales/Commissions.tsx`, `/admin/money/commissions` | Adapt to the concierge service: this brand's nouns and rules. |
| Already paid outside the platform (22) | PiggyBank (no column): G | mig `0780`, `record_manual_payment` | Take as is; rename CarmaCars nouns. |
| Role KPI targets (25) | PiggyBank (no column): G | mig `1504_r35c_role_kpis` (`kpi_*`, `app.role_kpis`, `kpi_board`, `staff_scorecard`), `0057`, `f/kpis`, `f/va/Scorecard.tsx` | Take as is; rename CarmaCars nouns. |
| Townhall details (25) | PiggyBank (no column): G | mig `1062_r35k_townhall` (`townhall_weekday`, `townhall_time`, `townhall_minutes`, `townhall_call_url`, `townhall_finance_to_staff`), `1068`, `1505_r35c_townhall_deck` (`townhall_stories`, `townhall_social`, `townhall_attendance`, `app.townhall_lockouts`), `2590`, `api/townhall-join`, `api/townhall-ics` | Take as is; rename CarmaCars nouns. |
| Sales remote tiers and first-reply targets (25) | PiggyBank (no column): A | mig `0058_staff_commissions` (`staff_commission_bps`, `sales_tier_*`), `0174` (`sales_remote_*`), `0177`, `f/sales` | Adapt to the concierge service: this brand's nouns and rules. |
| 'Stuck?' help thresholds (26) | PiggyBank (no column): G | mig `0510_marketing_team_and_stuck_help` (`stuck_help_on`, `stuck_idle_minutes`, `stuck_errors`), `f/help` | Take as is; rename CarmaCars nouns. |
| In-portal guides (data, access, PDF) (26) | PiggyBank (no column): G | mig `0044_guides_manual_records` (`guides`, `guide_sections`, `guide_reads`, `guide_pdfs`, `app.guide_publish`), `web/src/features/guides/markdown.ts`, `web/scripts/guides-pdf.mjs`, `/<portal>/guide`, `/guide-pdf/<portal>` | Take as is; rename CarmaCars nouns. |
| CI minutes policy (26) | PiggyBank (no column): G | `.github/workflows/ci.yml`, `verify.yml`, `docs/ci-minutes.md`, mig `0044` | Take as is; rename CarmaCars nouns. |
| Guide screenshot upkeep (0049) (26) | PiggyBank (no column): G | mig `0048`, `0049`, `0050`, `web/scripts/guide-upkeep.mjs` | Take as is; rename CarmaCars nouns. |
| Guide upkeep retry ladder and queue clearing (26) | PiggyBank (no column): G | mig `0059_guides_auto_sales_commission_only` (`app.guide_auto_update`), `web/scripts/guide-upkeep.mjs` | Take as is; rename CarmaCars nouns. |

### Rows in R5

| Inventory row (section) | Mark | CarmaCars files to open | What to build or change here |
|---|---|---|---|
| Partner CRM sync (12) | PiggyBank (no column): A | `f/partner-crm`, `i/crm`, `api/jobs/partner-crm`, mig `0147` | Only if a partner asks for it |
| Investor search traction (13) | PiggyBank (no column): G | mig `1507` | With investor portal |
| Kickbacks and repair costs in profit (22) | PiggyBank (no column): A | `/admin/money/kickbacks`, `api/staff/profit-extras`, mig `0581` | Port `/admin/money/kickbacks`, `0581` |
| Finance model sheets (22) | PiggyBank (no column): A | `f/finance-model`, `s/finance-model.ts`, `/admin/money/model`, `app/admin/money/model/excel`, mig `0420` | Port `f/finance-model`, `0420` |
| Investor statements + docs + signing (23) | PiggyBank (no column): G | `/investor/statements`, `/investor/sign`, `app/investor/statements/year/[year]` | Off by default |
| Investor updates (23) | PiggyBank (no column): G | `/investor/updates`, mig `0580` | Off by default |
| Careers site + applications (25) | PiggyBank (no column): G | `/careers`, `/careers/[slug]/apply`, `f/careers`, `s/careers.ts`, mig `0173`, `0179`, `0180`, `0219`, `1067`, `docs/source/va_hiring_package.md` | Own careers page only if hiring |
| Scoring and stages (25) | PiggyBank (no column): G | `/admin/hiring`, `sa/hiring.ts`, mig `0173`, `0226`, emails `applicant_*` | Only if hiring |
| Interview booking (25) | PiggyBank (no column): G | `/careers/book/[token]`, `/careers/book/[token]/confirm`, mig `0179`, `0189`, `0199`, `0211`, `0229`, `1068`, `2590` | Only if hiring |
| Google Meet interviews (25) | PiggyBank (no column): G | `f/meet`, `s/meet/google.ts`, `api/google/calendar/*`, `api/jobs/meet`, mig `2303` | Only if hiring |
| AI interviews (25) | PiggyBank (no column): G | `/careers/interview/[token]`, `s/interviews.ts`, `api/jobs/interviews`, mig `0380`, `0585`, `2590`, `2672`, `2680`, `2695`, `ch/11-06-interview-microphone.md` | Only if hiring |
| One-step Hire (25) | PiggyBank (no column): G | `s/hire.ts`, `s/invite.ts`, mig `0730`, `0970` | Only if hiring |
| Staff onboarding gate (25) | PiggyBank (no column): G | `f/staff-onboarding`, `/staff/welcome`, `sa/welcome.ts`, mig `1060`, `1151`, `1154`, `2251`, `2373`, `2470`, email `staff_agreement_reminder` | Only if hiring |
| Academy (25) | PiggyBank (no column): G | `f/academy`, `s/academy.ts`, `/admin/academy`, `/staff/academy`, `api/academy/video`, mig `0207`, `0208`, `0731`, `0802`, `0840`, `0842`, `2301`, `2151` | Only if hiring |
| Schedules (25) | PiggyBank (no column): G | `f/staff-schedule`, `/admin/schedules`, `/staff/schedule`, mig `1502`, `2250` | Only if hiring |
| Clock, breaks, inactivity (25) | PiggyBank (no column): G | `f/staff-clock`, `/admin/timesheet`, `/staff/timesheet`, `/staff/hours`, mig `1061`, `1800`, email `staff_inactivity_warning` | Only if hiring |
| Team group messages (25) | PiggyBank (no column): G | email `staff_team_group` | Only if hiring |
| Who has not signed (25) | PiggyBank (no column): G | `f/manual` | Only if hiring |
| Booking split (22) | PiggyBank (no column): A | mig `0007` | Adapt to the concierge service: this brand's nouns and rules. |
| Commission base: what comes off on refunds (22) | PiggyBank (no column): G | mig `0079` audit fixes | Take as is; rename CarmaCars nouns. |
| Staff schedules and duty board (25) | PiggyBank (no column): G | mig `1502_r35c_staff_schedules` (`staff_schedules`, `app.staff_day_status`, `staff_late_grace_minutes`), `1061` (`va_clock_starts`, `va_clock_days`), `/admin/schedules`, `/staff/schedule`, alert `staff_clock_reminder` | Take as is; rename CarmaCars nouns. |
| Breaks and idle rules (25) | PiggyBank (no column): G | mig `1800_r35d_breaks_idle` (`va_breaks_paid`, `va_break_reminder_minutes`, `va_idle_alert_minutes`, `va_idle_followup_minutes`, `va_idle_nudge_minutes`, `va_idle_call_grace_minutes`, `va_idle_townhall_grace_minutes`, `kpi_idle_minutes_week`), `f/staff-clock/ActivityBeat.tsx` | Take as is; rename CarmaCars nouns. |
| Academy quiz rules (25) | PiggyBank (no column): G | mig `1154_r35g_approval_academy_rebooking` (`academy_read_wpm`, `academy_fail_cooldown_minutes`, `academy_attempts_per_day`, `academy_rapid_seconds`), `0207_academy` (`academy_gate`, `academy_pass_bps`), `2251_no_academy_grace`, `f/academy` | Take as is; rename CarmaCars nouns. |
| Staff onboarding approvals (25) | PiggyBank (no column): G | mig `1060_r35k_staff_onboarding`, `1151_r35g_staff_onboarding_gate`, `1154`, `2680`, `f/staff-onboarding/{Approvals,Pipeline}.tsx`, settings `whatsapp_sales_group_url`, `whatsapp_team_group_url`, `staff_onboarding_gate` | Take as is; rename CarmaCars nouns. |
| Hiring rules and AI interview settings (25) | PiggyBank (no column): G | mig `0380_ai_interviews` (`hiring_ai_*`), `0585` (`hiring_ai_answer_seconds`, `hiring_ai_retakes`, `hiring_ai_video_days`), `1060` (`hiring_refer_va_to_sales`, `hiring_auto_hire_sales`, `hiring_ai_all_roles`), `1067` (`in_person_area_km`), `2590` (`hiring_ai_auto_decide`, `hiring_ai_harder`), `2680`, `2695`, `0173` (`hiring_sms_reminders`, `hiring_apply_hourly_limit`) | Take as is; rename CarmaCars nouns. |
| Hiring roles, screening and booking (25) | PiggyBank (no column): G | mig `0173_careers_hiring` (`app.hiring_score`, `app.hiring_screen`, `public.server_hiring_apply`, `public.hiring_role_public`), `f/careers`, suite `99_careers_hiring.sql` | Take as is; rename CarmaCars nouns. |
| Interview days and slots (25) | PiggyBank (no column): G | mig `0173`, `0181_no_evening_reminder` | Take as is; rename CarmaCars nouns. |
| Interview rubric and ranking (25) | PiggyBank (no column): G | mig `0173`, `/admin/hiring`, `sa/hiring.ts` | Take as is; rename CarmaCars nouns. |
| Applicant privacy (25) | PiggyBank (no column): G | mig `0173` | Take as is; rename CarmaCars nouns. |
| Remote assistant screening and firm rate (25) | PiggyBank (no column): G | mig `0179_va_screening`, `0180_va_firm_rate`, `hiring_roles` | Take as is; rename CarmaCars nouns. |
| Application pay-mismatch note (25) | PiggyBank (no column): G | `f/careers` | Take as is; rename CarmaCars nouns. |
| Hiring decisions and "Emails to send" (25) | PiggyBank (no column): G | mig `0226_hiring_decisions`, `f/careers/decisions.ts`, suite `99_release_23.sql` section 4 | Take as is; rename CarmaCars nouns. |
| Remote applicants go to the AI interview (25) | PiggyBank (no column): A | mig `0535`, `99_r27b_remote_to_ai.sql`, email `applicant_ai_interview_sorry` | Adapt to the concierge service: this brand's nouns and rules. |
| AI interview for remote roles: flow, questions, follow-ups, privacy (25) | PiggyBank (no column): G | mig `0380`, `0381`, `s/interviews.ts`, `f/careers/{Interview.tsx,ai-interview.ts,admin/AiInterview.tsx}`, `api/jobs/interviews`, email `applicant_ai_interview` | Take as is; rename CarmaCars nouns. |
| Staff pay details (25) | PiggyBank (no column): G | mig `0730`, `f/staff/pay-details` | Take as is; rename CarmaCars nouns. |
| Academy gate: Welcome page, waivers, guide-driven review (25) | PiggyBank (no column): G | mig `0802`, `0840`, `0842`, `f/academy/{gate.ts,GateCard.tsx}`, `supabase/seed/academy/r34.mjs` | Take as is; rename CarmaCars nouns. |
| Staff agreement gate and team groups (25) | PiggyBank (no column): G | mig `1060`, `staff-agreement-auto.ts` | Take as is; rename CarmaCars nouns. |
| Staff onboarding gate: academy, agreement, WhatsApp, in order (25) | PiggyBank (no column): G | mig `1151`, `app.staff_fully_onboarded` | Take as is; rename CarmaCars nouns. |
| Applicant location checks (25) | PiggyBank (no column): G | mig `1067` | Take as is; rename CarmaCars nouns. |
| Welcome says what the agreement waits for (25) | PiggyBank (no column): G | mig `2470` | Take as is; rename CarmaCars nouns. |
| Hiring pipeline and onboarding approval in sight (25) | PiggyBank (no column): G | `r43-ux`, `features/staff-onboarding/Pipeline.tsx` | Take as is; rename CarmaCars nouns. |

### Not built (reason given)

| Inventory row (section) | Mark | CarmaCars files to open | What to build or change here |
|---|---|---|---|
| Cloudflare Worker target (OpenNext) (1) | PiggyBank (no column): G | `web/custom-worker.ts`, `web/wrangler.jsonc`, `web/open-next.config.ts`, `scripts/deploy/{cloudflare.sh,wrangler-config.mjs,keep-assets.mjs,open-next/}` | Spec D1: Node standalone in Docker only |
| Dual hosting switch (1) | PiggyBank (no column): G | `l/platform/runtime.ts`, `docs/hosting/off-cloudflare.md` | Spec D1: one hosting target, no `HOSTING_TARGET` |
| Worker rollback, tail and logs (1) | PiggyBank (no column): G | `wf/worker-rollback.yml`, `worker-tail.yml`, `cf-logs.yml`, `web/scripts/{cf-errors,cf-traffic,cf-analytics}.mjs` | Rollback is `ci.yml` workflow_dispatch `rollback` (previous image) |
| Phone line check (3) | PiggyBank (no column): G | `wf/quo-check.yml` | No shared line; Telegram is the main channel |
| Phone sign-in by SMS code (6) | PiggyBank (no column): G | mig `0091_phone_sign_in`, `s/auth-sms.ts`, `api/webhooks/auth-sms`, `sa/phone-auth.ts` | Telegram-first brand; no SMS provider by default |
| Phone without SMS (abroad) (6) | PiggyBank (no column): G | mig `0843_hotfix_contact_phone` | No SMS sign-in by default |
| Limit-reached falls back to text (9) | PiggyBank (no column): G | mig `0212_email_limit_texts` | No texts by default |
| Quiet hours (customer texts) (9) | PiggyBank (no column): G | mig `0282_text_quiet_end_clock`, `1871_r35gaps4_renter_text_quiet` | No texts by default |
| Quo webhook intake (10) | PiggyBank (no column): G | `api/webhooks/quo`, `f/phone/webhook.ts`, mig `0085_quo_phone`, `0270`, `0535` | Not on the shared line |
| Caller matching (10) | PiggyBank (no column): G | mig `0085_quo_phone` (`app.phone_match`), `0190_quo_contacts_visitor_names` | Not on the shared line |
| Caller pop-up (incoming call) (10) | PiggyBank (no column): G | `f/caller/{CallerPopup.tsx,model.ts,caller.css}`, `api/staff/phone`, mig `0800_r34n_caller_popup`, `0970_r35z_roles_alerts`, `ch/11-08-r34-caller-popup.md`, e2e `caller-popup.spec.ts` | Not on the shared line |
| Pop-up behaviour (10) | PiggyBank (no column): G | `f/caller/CallerPopup.tsx`, `ch/11-12-r43-call-helper.md` | Not on the shared line |
| After-call summary (10) | PiggyBank (no column): G | mig `0085_quo_phone`, `1880_r35_call_recordings`, `s/twilio-call.ts`, `i/transcribe`, `api/staff/phone/recording` | No calls |
| Missed-call handling (10) | PiggyBank (no column): G | mig `0085_quo_phone`, `0950_r35y_sales_leads`, `2321_r37_calls_first`, `1061_r35k_clock_partners_unanswered`, `f/unanswered` | No calls |
| Quo contacts sync (10) | PiggyBank (no column): G | `f/phone/quo-contacts.ts`, `api/jobs/phone`, mig `0190_quo_contacts_visitor_names` | No Quo |
| Call and Text buttons via Quo (10) | PiggyBank (no column): G | `f/phone/{QuoButtons.tsx,quo-links.ts}`, mig `0500_consolidation` | Telegram button instead (main call to action) |
| Site Call button (Twilio bridge) (10) | PiggyBank (no column): G | `s/twilio-call.ts`, `f/phone/twilio.ts`, `api/webhooks/twilio/[leg]`, mig `0970_r35z_roles_alerts`, `1880_r35_call_recordings` | No calls |
| Caller's own mobile (10) | PiggyBank (no column): G | `f/phone/my-number.ts`, mig `2460_r40_caller_mobile`, `2461_r40_calls_guides` | No calls |
| Lead hold on a call (10) | PiggyBank (no column): G | mig `2320_r37_cs_lead_hold` | No calls |
| Calls first rule (10) | PiggyBank (no column): G | mig `2321_r37_calls_first` | Telegram-first |
| Quiet hours on phone (10) | PiggyBank (no column): G | mig `1871`, `1872`, `0466`, `0282` | No calls |
| Call transcription + summaries (11) | PiggyBank (no column): G | `i/transcribe/workers-ai.ts`, mig `1880` | No calls |
| Places gazetteer pipeline (13) | PiggyBank (no column): G | `web/scripts/places/{build,load}.mjs`, `wf/places.yml`, `/place-data`, mig `0095`, `0108` | Not a local business |
| Stripe payments (17) | PiggyBank (no column): G | `i/payments/stripe.ts`, `s/pay-card.ts`, `/account/bookings/[number]/pay`, `s/stripe-events.ts`, `api/webhooks/stripe` | Crypto payment flow instead (new, R3); card processor only if one accepts the brand |
| One card charge (17) | PiggyBank (no column): G | mig `0680` | No card charges |
| Card payments outside + Stripe link (17) | PiggyBank (no column): G | mig `0201`, `1081` | No card processor |
| Field shifts and picker (20) | PiggyBank (no column): G | `f/staff-schedule`, `/staff/field/shifts`, mig `0931`, `1770`, `2250` | No field staff |
| Clock in/out with location (20) | PiggyBank (no column): G | `f/staff-clock`, mig `0881`, `1061` | No field staff Location is asked only of field staff; customer service, Fleet and Finance clock in without it (`1061`). |
| Townhall (25) | PiggyBank (no column): G | `f/townhall`, `/admin/townhall`, `/staff/townhall`, `api/townhall-ics`, `api/townhall-join`, mig `1062`, `1068`, `1505`, `2590` | Not needed for a standalone brand |
| Payroll (25) | PiggyBank (no column): G | `f/payroll`, `/staff/payroll`, `sa/staff-pay.ts`, mig `0931`, `1503`, email `staff_pay_statement` | Outside this repo |
| Sales leaderboard and KPI scorecards (25) | PiggyBank (no column): G | `f/sales-leads/SalesDashboard.tsx`, `f/kpis` | Sales leaderboard from the sales dashboard only; no staff points, badges or challenges (not wanted). |
| Photos stuck in processing (29) | PiggyBank (no column): G | mig `2372`, `2450` | n/a |
| Missed debit recovery (29) | PiggyBank (no column): G | mig `0871` | n/a |
| Expired holds fallback (29) | PiggyBank (no column): G | mig `2650` | n/a |
| Calendar feed recovery (29) | PiggyBank (no column): G | mig `0062` | n/a |
| Phone sign-in: hook, intent and linking rules (6) | PiggyBank (no column): G | mig `0091_phone_sign_in`, `web/src/features/auth/sms-hook.ts`, `web/src/server/actions/phone-auth.ts` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Sign without confirming the account; fix a wrong phone while signing (6) | PiggyBank (no column): G | mig `0183`, `f/signing/EsignFlow.tsx` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Tables become cards on a phone (7) | PiggyBank (no column): G | shared `Table`, portal CSS | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Text alert routing rules (9) | PiggyBank (no column): G | mig `0096_text_alerts`, `web/src/features/phone/` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Text alert opt-out confirmations and quiet hours (9) | PiggyBank (no column): G | mig `0096` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Text quiet hours end on the Toronto clock (9) | PiggyBank (no column): G | mig `0282_text_quiet_end_clock` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| AI auto-reply settings (10) | PiggyBank (no column): G | mig `2110_r36x_auto_replies` (`auto_reply_*`), `2515_r40_go_live_settings`, `2751_r43_auto_reply_after_staff`, `s/auto-reply.ts`, `f/auto-reply`, `api/webhooks/meta` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Live chat staff handling and settings (10) | PiggyBank (no column): G | mig `0060` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Quo webhook mechanics, STOP words, AI limits (10) | PiggyBank (no column): G | mig `0085_quo_phone`, `web/src/features/phone/`, `scripts/deploy/quo.mjs` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Quo webhook duration rounding (10) | PiggyBank (no column): G | `api/webhooks/quo`, `ch/2026-10-27-quo-whole-seconds` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Text button sends once (10) | PiggyBank (no column): G | mig `0535` (`app.phone_compose`), `QuoButtons.tsx`, `/api/staff/phone`, `s/phone.ts`, `l/postgrest.ts`, `friendly.ts` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Call from the site needs the caller's mobile (10) | PiggyBank (no column): G | mig `2460`, `2461`, `QuoButtons.tsx` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Card payment guard settings (17) | PiggyBank (no column): G | mig `0129` (`stripe_moto_enabled`), `0230`, `0262_debit_deposit`, `0750`, `2650`, `s/pay-card.ts` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Card payment hotfix (extended authorization refusal) (17) | PiggyBank (no column): G | `ch/2026-10-30-card-hold-no-extended-authorization`, `s/pay-card.ts`, `i/payments/stripe` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Text first by default (17) | PiggyBank (no column): G | mig `0213`, `0212`, `f/offers/model.ts`, `OfferComposer.tsx` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Edit the agreement (every printed field) (18) | PiggyBank (no column): G | mig `0183_staff_docs_insurer_agreement` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Standing weekly shifts (20) | PiggyBank (no column): G | mig `1770_r35sp_shift_picker` (`field_standing_shifts`, `field_standing_ahead_days`, `field_shift_book`), `/staff/field/shifts` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Field availability grid (20) | PiggyBank (no column): G | mig `1770_r35sp_shift_picker` (`staff_profiles.availability_grandfathered`), `f/staff-schedule` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Minimum shifts and unclaimed-slot alerts (20) | PiggyBank (no column): G | mig `1770_r35sp_shift_picker` (`field_min_shifts_week`, `field_claim_ahead_days`, `field_unclaimed_alert_hours`) | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Give up and swap a shift (20) | PiggyBank (no column): G | mig `0931_r35x_field_shifts_pay` (`field_offer_alert_hours` 12, `field_late_cancel_hours` 24), `1051` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Jobs belong to shifts, not people (20) | PiggyBank (no column): G | mig `1051_r35s2_shift_jobs` (`field_jobs_auto`, `field_jobs_auto_assign` = `least_busy`), `0880_r35t_field_assign_gate`, `2250_field_on_today` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| One rate card form and what each rate means (20) | PiggyBank (no column): G | mig `0064_rates_form_sample_delete` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Deleting sample cars with requests, stale requests (20) | PiggyBank (no column): G | mig `0064` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Public car code (20) | PiggyBank (no column): G | mig `0079`, `0087` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Standard settings on every car added (20) | PiggyBank (no column): G | mig `0087`, `0079` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Listing row made when a car is added (20) | PiggyBank (no column): G | mig `0079` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Returned in one tap (20) | PiggyBank (no column): G | `f/handover/{ReturnedButton.tsx,returned.ts}`, mig `0195`, `99_r32_booking_flows.sql` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Payroll run (22) | PiggyBank (no column): G | mig `1503_r35c_payroll` (`va_salary_defaults`, `va_salary_currency`, `payroll_submit`, `payroll_adjust`, `payroll_pay_all`, `my_pay_stubs`), `0165`, `f/payroll`, `/admin/money/field-pay`, `/staff/payroll`, email `staff_pay_statement` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Field pay rules (22) | PiggyBank (no column): G | mig `0165_field_pay_class_rules_mode` (`field_default_hourly_cents`, `field_overtime_*`, `field_vacation_pay_bps`, `field_shift_max_hours`), `0881_r35t_clock_location` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Interview reminder as a text only (25) | PiggyBank (no column): G | mig `0199_interview_reminder_text_only` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Interview slots follow the Toronto clock (25) | PiggyBank (no column): G | mig `0189_interview_slots_dst` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Hiring calls table and Previous/Next call (25) | PiggyBank (no column): G | `/admin/hiring` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| No interview invitation without an open call time (25) | PiggyBank (no column): G | mig `0211_hiring_waiting_for_day`, email `applicant_new_times`, suite `99_hiring_waiting_for_day.sql` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Interview mode follows the role; remote calls confirmed (25) | PiggyBank (no column): G | mig `0229_hiring_call_confirm`, `f/careers/ConfirmCall.tsx`, `/careers/book/[token]/confirm`, `s/actions/careers.ts` (`confirmCall`), emails `applicant_confirm`, `applicant_unconfirmed` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |
| Field applicant live calls (25) | PiggyBank (no column): G | mig `1068` | Not a fit: phone, SMS, field or card-processor feature; Telegram-first brand with crypto payments |

## SEO pages (programmatic)

Owner request (2026-11-13): a very large number of search pages, built the way CarmaCars builds its place and vehicle pages. Full design in `SEO_PAGES.md` (this folder) and `docs/handoff/SEO_STRATEGY.md` in the Almash repo. Addressable URLs: 261,711,280 (261.7 million); launch sitemap: 1,780 URLs; the indexed set grows only through the quality gate. This section places the work in releases; it adds to the release sections above and wins where they disagree (for example a row above marked "not needed": the writing kit quality gates and the programmatic page counts are needed).

| Release | SEO pages work (families by ID from SEO_PAGES.md) |
|---|---|
| R1 | PB1, PB6, PB8 on the marketing site, sitemaps, IndexNow, cache, Search Console (the plan's R1 SEO rows) |
| R2 | PB2 merchant pages once cardholder transactions exist (cardholder portal) |
| R5 | PB5, then PB3, PB4, PB7 for reviewed countries only |

Rows this brings into the first family's release (inventory section 13, if not already placed there): Search terms x places (programmatic), Places gazetteer pipeline (world tier of `@almash/kit/places`, vendored), Region and scope switches, Place pages mechanics, Writing kit and Writing kit quality gates, Longer pages from real data, Sitemaps at scale, IndexNow + crawl speed, IndexNow and sitemap limits, Search Console API, Search growth loop settings, Index coverage tracking, Service synonyms: 'Also searched as', Programmatic page counts and sitemap limits, Search scope Full/Core and the crawler CPU guard, Edge page cache + last-good copy (as the Node + Cloudflare translation in SEO_PAGES.md section 2).

Acceptance added to that release: every item of SEO_PAGES.md section 5, starting with: `/spend/usdt/trc20` answers 200 with the issuer's minimum top-up, fees and limits and the live network fee with its date, at least 8 page-specific facts, Breadcrumb + FAQPage JSON-LD; the copy check refuses "legal in", "no ID required" and "guaranteed".


## Owner requirements queue (Nov 28)

This repo has no docs/owner/requirements.md; its backlog is this build plan, so the entry sits here. Queue it into the next release.

### Port the the source Nov 28 hotfixes
- Status: ported Nov 28 except the design kit guard (waits for the source to merge it); struck items carry their reason
- Proof: see the checklist lines below
- Test: src/lib/infra.test.ts, src/lib/sitemap-guard.test.ts, src/app/portal-css.test.ts, db/tests/02_security.sql
- Asked: Nov 28 14:01
- Owner: "Apply every single one of these changes to the Almash builds as well, and make sure you haven't left any changes hanging."
- Source: the owner's sister-platform commits of Nov 28 (ids below; the source repo is read-only). Owner, Nov 28 18:52: "For the Almash builds, just copy the relevant code. Don't build from scratch." So copy each item's source code (and its tests) and adapt only what must differ here: names, branding, the business's words and data. No source-platform name or wording stays in anything a user sees.
- Checklist (each: the source commit, what, why):
  - [~] 411ae7e7 settings cache: STRUCK. app._setting() and its siblings read pb.setting directly (db/migrations/0001_foundation.sql:191-202); there is no cached settings row, so no migration can read a stale one.
  - [x] 411ae7e7 mask SQL values in the deploy log. Proof: infra/mask-sql-errors.sed, infra/lib/common.sh:23 (mask_sql_errors), infra/lib/migrate.sh:108 (migration psql errors pass through it). Test: src/lib/infra.test.ts 'sql errors in the deploy log'.
  - [x] ddfd7354 to-do raised twice: already correct here. Proof: db/migrations/0003_ops_signals_leads.sql:28 (app._todo inserts with on conflict do nothing on the open-dedupe index, line 24). Test: db/tests/02_security.sql (a to-do raised twice by one key stays one open row), added now.
  - [~] ddfd7354 live refresh on an error panel: STRUCK. No error panel here; Live checks /api/live every 10 s and does nothing when it fails (src/components/client.tsx:86), so it never re-renders a failing page.
  - [x] ddfd7354 deploy says whether email uses Amazon SES. Proof: infra/lib/deploy.sh:117-132 (ses_report, called after verify at line 196): names a missing AWS_SES key or RESEND_API_KEY, never a value; no deploy line says Cloudflare first. Test: src/lib/infra.test.ts 'the deploy says whether email goes through Amazon SES'. No SES enabled setting exists here (providerOrder is by category, src/integrations/mail/index.ts:16).
  - [x] ee7f4cfc sitemap fails with a reason. Proof: src/lib/sitemap-guard.ts, src/app/sitemap.xml/route.ts (503, Retry-After, x-pb-reason, logged on the server). Test: src/lib/sitemap-guard.test.ts. Trimmed hub queries: no counterpart (one route, one query set).
  - [x] b7ac4b3f phone menu and tiles. Account menu part STRUCK: no account menu or hidden panel here, Sign out is a visible button in the portal side bar (src/features/portal/ui.tsx:22). Tiles part done. Proof: src/app/globals.css:90 (portal tiles 3 a row on a phone). Test: src/app/portal-css.test.ts.
  - [~] 14892176 top bar direct buttons: STRUCK. The portal has no Account or Alerts icon hiding pages; every page is a link in the always-visible side bar (src/features/portal/ui.tsx:12-21).
  - [ ] 2ed6b22f design kit guard: OPEN, waiting. Still WIP in the source (not merged to its live branch, checked Nov 28); port it when it merges.
  - [x] 7d669f9e and 088cdae2 usage notices and Cloudflare wording: nothing stale. Admin Usage (src/app/admin/usage/page.tsx) meters only this site's own counters (AI, chat, campaign and all email, push); there is no Worker CPU, Cloudflare Email or Resend-limit notice. Wording check: no Worker or Cloudflare Email text in src, emails, infra, scripts or .github (Cloudflare appears only as DNS proxy and R2 backup, which are real here). Proof: grep Nov 28. Test: GAP (a wording test is not added: YAGNI).
  - [x] 34c6e64d pg_temp last. Proof: db/tests/02_security.sql:25 now checks every SECURITY DEFINER function in public and app and names any that lacks it. Test: that assertion (database suite passes).
  - [~] 86471cf3 academy quiz: STRUCK. No academy or quiz screen exists here.
  - [x] 40f1160f process: hotfixes, no new release number. Proof: CLAUDE.md:21 (rule 11). Test: not testable, a written rule.
- Not applicable here: insurer rentals, referral credits, partner e-sign, car/field-shift items, WhatsApp group names, ads facts. This repo shares nothing with other businesses, so this entry names only the generic pieces. Items 'cache', 'pg' and 'race' apply only where this repo has the matching function or setting; if not, strike them with the reason.
- Done when: every box above is ticked with a Proof (file and line) and a Test, or struck out with a one-line reason, the change is on the default branch, and source items that were still pending (kit guard, usage notices) are re-checked against the source once they ship.
