> **Claude Code project: start with docs/handoff/START_HERE.md: it names what exists, what is next and how it goes live.**

# PiggyBank (piggybank.cards)

A non-KYC crypto card brand. The marketing site sends visitors to the Telegram bot (the main call to action); cardholders use a cardholder portal (the card issuer agreed it may be fully modified); a planned white-label concierge discount service lets cardholders buy discounted services, sold to other businesses under licence (iframe widget, super-admin and business-admin portals, white-label email, crypto payments).

This file is read at the start of every Claude Code session in this repo. Follow it as written. Output is final, not a brainstorm: no filler, no re-explaining basics. If something here or in the code is wrong, say so, fix it and carry on.

## How to work

1. Answer first, then next steps, then how it was checked, then edge cases only.
2. Batch requests. Queue every new request into the next release. Do not start a new agent or a new deploy per message. When a release ships, move straight on to the next one in `docs/handoff/BUILD_PLAN.md` without waiting to be asked.
3. One combined CI run per release. Helpers do not run CI themselves. Full checks (types, lint, unit tests, DB tests, e2e, copy check, SEO audit, schema marker) run before every deploy, and a deploy happens only when they pass. Speed never costs quality: no broken features, no broken builds.
4. At most 3 helper agents at once. Each gets a tight brief (goal, files, done-when) and reports back in about 15 lines with no repeats.
5. Use the cheaper model for routine work (merges, test fixes, guides, small bugs). Use the top model only for design-heavy or tricky work (money, security, the database rules, page design).
6. Screenshots only when a page's look changed.
7. Keep status updates short. Find and fix problems (broken data, bugs, dead links) yourself and report them; do not leave them for the owner to spot.
8. If work needs the owner's laptop or browser turned on, say so at once. For accounts and setup, do everything possible (see `docs/handoff/SETUP.md`) and tell the owner only when a button must be clicked by him.
9. Use the platform's own API or connector for site operations instead of clicking through a browser. If the API cannot do something, extend it.
10. Fresh session per release, seeded from `docs/KNOWLEDGE_BASE.md`. Update that doc at the end of each release (what shipped, what is next, open owner steps).
11. Fixes to the live site ship as hotfixes on the live branch, deployed as soon as the full checks pass; never under a new release name or number (owner, Nov 28: "Don't name it R52. Just do hot fixes and deploy them ASAP."). While a release has not gone live, new requests join it.

## Apps (owner rule)

Owner decision 2026-11-13: every business ships real iOS and Android apps. PiggyBank's app is a real native app (Expo, React Native) in `apps/piggybank-native`, on the kit's native parts. `apps/piggybank` is the earlier web shell and is not what ships.

- One app for every role. It reads the same data as the site through `/api/m/v1`; `apps/piggybank-native/parity.json` lists every page of the site and its native screen, and `node node_modules/@almash/kit/bin/native-parity-check.mjs piggybank` fails when a page is missing. A page with no native screen says why there.
- PiggyBank branding throughout (name, icon, splash, colours), bundle and package id `cards.piggybank.app`, universal links and app links for `piggybank.cards`, push notifications for every time-sensitive customer notice, native camera bridge, biometric unlock, share sheet. Push topics: card status, transaction, top-up received, concierge order updates, support replies. Telegram stays the main call to action inside the app. Ships in release R2A, right after R2 gives cardholders accounts. App review risk: Apple and Google review crypto and card apps closely (financial services must be offered by the entity that holds the licence or partnership; crypto features must follow guideline 3.1.5); the listing and in-app copy describe only what the issuer agreement allows.
- Store listing copy, keywords and screenshots written for PiggyBank, never copied from another brand. Apple guideline 4.3: the app must carry real native value, not just wrap the site.
- Developer accounts: PiggyBank's own Apple Developer Program and Google Play Console accounts, separate from Almash's, because PiggyBank is a standalone build (OPEN_QUESTIONS 6). Never publish PiggyBank from an Almash account and never put an Almash brand in its listing. Keys and signing files go to GitHub secrets, never the repo. Owner steps are in SETUP.md.

## Stack

- Next.js (App Router, TypeScript, `output: 'standalone'`) in one Docker container on its own server, behind Caddy, with Cloudflare's free proxy in front.
- Postgres on its OWN server, no Supabase services. Background work runs in the minute tick inside the Node process (`TICK=on`).
- Email: Amazon SES only. Messages: Telegram. Payments: crypto payment flow (no card processor by default).
- Files: on the server's disk (`fileStore()`), served through the app after a permission check.
- Node 22. No package without a size check. Heavy libraries by dynamic `import()`.

## Repo layout

```
src/app/(site)/        public pages            src/app/admin/          Admin portal
src/app/staff/         one staff portal         src/app/account/        customer portal(s)
src/app/api/           routes, webhooks, tick   src/app/sign-in/       staff sign-in + TOTP
src/features/<area>/   UI + logic per area      src/server/             server-only modules, actions in src/server/actions/
src/integrations/<x>/  adapter, real, fake      src/lib/                db/repo.ts (only driver import), schema-marker.ts, site-seo.ts
db/migrations/NNNN_lower_snake.sql              db/tests/*.sql
emails/                catalogue.json, src/, build.mjs, check.mjs
tests/e2e/, tests/lint/                         infra/ (own server), apps/piggybank-native/ (iOS and Android)
docs/KNOWLEDGE_BASE.md, docs/changes/, docs/releases/, docs/handoff/ (BUILD_PLAN, SETUP, OPEN_QUESTIONS)
.github/workflows/ci.yml                        from the kit's src/ci/ci.yml
```

CarmaCars to here: `web/src/app` to `src/app`, `web/src/features` to `src/features`, `web/src/server` to `src/server`, `web/src/integrations` to `src/integrations`, `web/src/lib` to `src/lib` (or the kit), `supabase/migrations` to `db/migrations` (renumbered), `supabase/tests` to `db/tests`, `supabase/functions/*` to jobs of the minute tick (`src/server/jobs.ts`), `web/tests` to `tests`, `emails` to `emails`.

## Copy from CarmaCars first

The CarmaCars repo is attached READ-ONLY. Never edit, commit, push or open a pull request there.

1. Find the feature's row in the Almash repo's `docs/spec/carmacars-inventory.md` (BUILD_PLAN.md names every row and its release).
2. Open every file and migration the row cites in the attached CarmaCars repo, plus their tests (`supabase/tests`, `web/tests/e2e`) and the emails it sends (`emails/catalogue.json` codes).
3. Port: copy the code into the matching path here. Migrations are re-written as new numbered migrations here, with a header line `-- ported from carmacars <file>`; never reuse CarmaCars numbers.
4. Adapt: this business's nouns (no car, vehicle, renter, fleet, VIN, plate wording left), its roles, its settings, the kit in place of CarmaCars helpers the kit already has.
5. Port the tests with the code and make them pass. Then grep the ported files for `carmacars`, `CarmaCars`, car words, CarmaCars URLs, phone numbers and emails: none may remain.

Only write new code when no row covers the feature, and say so in the change record.

## Source of truth

- GitHub is the source of truth for the code and the database. Nothing lives only on a server or in a dashboard.
- Database changes are numbered migrations in `db/migrations/` named `NNNN_lower_snake.sql` (four digits). Once on `main` a migration is never edited, renamed or removed; a fix is a new migration. `npx almash-check-migrations` enforces it.
- Schema marker: every migration ends with `update app.schema_marker set version = NNNN, applied_at = now();`. `src/lib/schema-marker.ts` exports `SCHEMA_MARKER = 'NNNN'` (a unit test fails until it equals the highest file number). Every response carries `x-almash-schema: NNNN`; `GET /api/health` returns `{ok, biz, version, schema, db_schema}`. `schema < db_schema` means "site older than database"; `schema > db_schema` fails the deploy.
- Changing an existing function: start the migration with the kit's `patch-fn.sql.tmpl` and call `pg_temp.patch_fn('app.fn(args)'::regprocedure, 'old text', 'new text')`; it stops when the old text is not found, so a change another migration made is noticed. A replacement function copies grants with `pg_temp.copy_grants`.
- Generated types (`npm run db:types`, `src/lib/db/types.ts`) are never edited by hand; CI regenerates them and fails on a diff.
- Drift check on deploy: the live schema must equal the schema built from the migrations. Nobody changes a live database by hand.
- One change record per migration in `docs/changes/`, and release notes in `docs/releases/`.
- Settings (prices, fees, limits, wording an Admin may change) live in a settings table, never as constants in code.
- No dead code. One implementation per rule: search before writing a helper.

## Security

- Row-level security on every table in `public` and `app`. A new table gets an admin policy only and nothing for `anon` or `PUBLIC`; no write policy that is a plain `true`. `db/tests/01_rls.sql` enforces it.
- Every `SECURITY DEFINER` function sets `search_path`; execute is revoked from `public, anon, authenticated` and granted to `service_role` only, unless it is a deliberate visitor function (then it calls the rate check). The callable list is pinned by `db/tests/02_security.sql`, so adding one is a visible decision.
- Staff reads and writes from the server go through `app.door(p_staff, p_aal, p_call, p_name, p)` with an asserted allow-list.
- Business rules and role checks live in the database; the UI only mirrors them. Every rule has a DB test.
- Roles: super_admin, admin, support, growth (staff, own sign-in; growth sees no cardholder); business_admin (concierge licensee); cardholder. Browser roles never delete; the server validates and writes. Suspending a person ends access at once.
- Staff sign in through this app's own sign-in with TOTP; customers (cardholders, business admins) sign in with their own accounts.
- Audit log for every sensitive change, with a per-person activity view.
- Rate limits on every visitor-callable write (`app.rate_check`). Turnstile on public forms. Bot shield and crawl scope in `middleware.ts`.
- Nonce CSP, HSTS, frame-ancestors none, cross-site write guard (`kit/security`).
- Secrets stay on the server (`server-only`). Only `NEXT_PUBLIC_*` values reach the browser, and none of them is a secret.
- Webhooks verify the provider's signature on the raw body and fail closed.
- Uploads: size cap, file type read from the bytes, storage key built by the server.
- Public repo hygiene: treat this repo as public. No secrets, keys, passwords, real names, real phone numbers, real emails, customer data or account numbers in code, tests, fixtures, docs, commit messages, logs, URLs or screenshots. Logs carry ids, not emails or phone numbers. gitleaks runs in CI.
- Test data uses `example.test` addresses, `+1 555 01xx` style fake numbers and made-up names.
- `npm audit --omit=dev` shows no high or critical finding at release time.
- Non-KYC brand: never ask for or store identity documents. Collect the least data that works (email or Telegram handle).
- Card numbers, CVV and PINs never touch this server: card data stays at the issuer; the portal shows what the issuer API returns, masked.
- Copy never promises anonymity from the law, never gives investment advice.

## SEO must-haves (kit `seo` checklist, every release)

- Home, how it works, fees, FAQ, use-case pages, guides; Organization, WebSite, FAQ, Breadcrumb JSON-LD; the Telegram call to action on every page.
- Every indexable page: unique title 20 to 60 characters, description 70 to 160, canonical on its own https origin with no query and no trailing slash, exactly one `<h1>`, headings in order, alt text on every image.
- Organization and WebSite JSON-LD on every page; Breadcrumb on every inner page; the page's own type where it is one. Ratings only with real reviews.
- Open Graph and Twitter tags with a working `/og` share image.
- `robots.txt` closes sign-in, portals, `/api`, `/internal`; lists the sitemap. Staging is closed.
- Sitemap: only indexable, canonical, 200 pages; under 50,000 URLs a file; honest lastmod.
- Private pages `noindex` with no canonical; no indexable page carries noindex. A missing URL answers 404.
- Every page linked from another and within three clicks of home. Descriptive link text.
- Copy passes copy-lint. `llms.txt` served. Search Console connected, sitemap submitted, IndexNow on changes. The `seo` CI job is required.

## Phone and messages

Not on the Almash shared line. Telegram is the main channel: the bot and staff replies land in one staff inbox here (new Telegram adapter in `src/integrations/telegram`, with a fake). Email through this brand's own SES account. No calls or texts unless the owner adds a number later.

## How to use @almash/kit

Installed, not copied (almash REQ-078): package.json pins `"@almash/kit": "git+https://github.com/almashdev/almash.git#kit-vX.Y.Z"` and code imports `@almash/kit/<module>` or `@almash/kit/src/<module>/<file>.ts`. Upgrade by bumping the tag; never copy or edit kit files here (put changes in a wrapper, or change the kit). Modules to take: security, auth, db, email, payments (only the parts that fit crypto, see BUILD_PLAN), storage, track, live, alerts, sort, seo, guides, forms, time, platform, lint, ui; SQL templates `platform`, `door`, `signals`, `alerts`, `gsc`, `patch-fn`, `test-helpers`. Not taken: sso, internal, comms, telephony.

## Speed budgets

- Public pages: LCP under 2.5 s on a mid phone, no layout shift, images resized on upload and served responsive.
- Lists read in one query (no N+1). Pages that need several reads run them in parallel. Every join foreign key has an index.
- Public reads are cached with a last-good copy. Lighthouse runs in CI. Pages stay readable and fast at 375px wide.

## Testing and CI

- `.github/workflows/ci.yml` from the kit: check job (text check, gitleaks, lint, types, migration guard, unit, DB suite, generated types, build, smoke, SEO audit, e2e at 375 and 1440 with axe, `npm audit`) then deploy only after the check passes, with a post-deploy live check that fails the deploy on 5xx or a broken sign-in.
- One combined CI run per release. No scheduled workflows (health runs on the server).
- Flaky is failure. No focused tests. Crawl as every role before a release.

## Look and copy

- Plain words. Short sentences. Positive wording. No long dashes (em or en) anywhere in copy, docs or SQL; use a comma, a colon or a full stop. `almash-check-text` enforces it.
- One shared UI kit and tokens file for the public site and every portal (`@almash/kit/ui` tokens.css, brand by CSS variables). No one-off button styles.
- Forms that cannot send list what is missing beside the send button and keep what was typed. Database refusals are shown in plain words.
- New lists sort newest first. Lists and detail pages update live without a reload.

## Staff portals

- Every Admin portal upgrade is also applied to each staff role's portal it is relevant to (for example visitors and the live map for Sales). Say which roles got it.
- Site-wide fixes are checked on every page and every role, not a sample (the crawl-as-every-role test).

## Standalone (no Almash hub)

PiggyBank shares nothing at runtime with the Almash businesses: its own server, database, backups, CI, staff sign-in, email account and secrets. It is not on the hub, not on SSO and not on the shared phone line. The one thing shared is the code package `@almash/kit`, installed from its tag; kit files are never copied into this repo. Code may be copied from the CarmaCars repo, then adapted.

- Staff sign in here: email, password, then a code or a passkey. Two-step sign-in is mandatory for staff.
- Infra is in `infra/` (one app, `bin/pb`); docs/runbooks/ says how to set up, restore and repair the server.
- The internal API contract (`/internal/v1`) is not built.

## Other businesses

Do not put plans, numbers or details of any Almash business, or of CarmaCars, in this repo's docs, code or commits. The app never calls or names any Almash host.

## Email branding (owner rule)

Every email this business sends: transactional, marketing, staff, owner, supplier, hiring: is written and designed in **this business's own brand**: its name, logo, colours, fonts, tone of voice, sender name and address (on its own domain), signature and footer (legal line, address, unsubscribe). Never send as another Almash brand, never as CarmaCars, never unbranded. Build one brand theme for the email templates in R1 (copy CarmaCars' email layout and catalogue from `emails/` and `web/src/emails`, then re-skin) and use it for every email in every later release. Acceptance: every template renders with this brand's theme in the email preview test; no other brand's name or colours appear.

## Decisions made in R1 (these override the wording above where they differ)

- Hosting (owner rule, 2026-11-13): no Vercel and no Cloudflare Workers. Next.js standalone in one container behind Caddy on the brand's own server; Cloudflare is DNS and proxy only. See `docs/hosting/README.md`.
- The kit is installed from its tag (`"@almash/kit": "git+https://github.com/almashdev/almash.git#kit-vX.Y.Z"` in package.json) and imported as `@almash/kit/<module>` or `@almash/kit/src/<module>/<file>.ts`; it is never copied into this repo.
- Build a feature once and reuse it everywhere (owner, Dec 6: "Don't rebuild a feature everywhere it has to be used."). A feature two or more Almash businesses need lives in the kit (almashdev/almash packages/kit) and this repo only configures it (words, colours, settings, data). Never copy kit files or another brand's feature into this repo; change the kit, publish it with that repo's `scripts/kit-release.sh` (tag kit-vX.Y.Z) and bump the version here (almash REQ-078).
- Database layout: tables in schema `pb`, functions in schema `app`, no table privilege for any role but the owner. The door takes the session id, `app.door(p_sid, p_call, p_name, p)`, and checks the session, the second step and the role itself. The slim Supabase services (auth, rest, storage) are not needed in R1: staff sign in through this app, and the server connects as a login role that is a member of `service_role`.
- The minute tick runs inside the Node process (`TICK=on`).
- Email (kit 0.1.2): Amazon SES for every email, marketing included. No second provider.
- Checks run by `scripts/check.sh` (the same list CI runs).
- The schema header is `x-schema` (not the platform's header name): public responses of this standalone brand name no other company.
- Next.js is pinned to a release with no open high or critical advisory (`npm audit --omit=dev` is part of CI).

## Check every build before it is done (REQ-133)

This is how you confirm that what you built is right, for everything you build. It works with the definition of done in docs/, not instead of it.

1. **Compare.** Put the result next to the request and a real example: our design, the existing feature, or a product that does it well.
2. **Try it as the person who uses it**, on a local or test copy first. Never try it with real money, real customers or real messages, there or on the live site.
   - Screen: render it at 375 and 1440 px and click through it.
   - Feature: walk the whole path for every role it touches, including empty, wrong input and not allowed.
   - Money: work an example by hand first, then match the code to it, including zero, partial, refund, repeated press and rounding.
   - Email, text or notice: render it and read it as the recipient: every name, figure, date and link.
   - Bug fix: see the bug first, then see that it is gone, and look for the same cause elsewhere.
   - Job or agent: run it once and read what it wrote; run it again to see that nothing happens twice.
   - Picture, video, game or deck: look at it, and check consecutive frames for flicker.
3. **Fresh review, once, before it merges.** A separate reviewer on a cheaper model gets only the request, the diff and, for anything seen, the rendered pictures, and criticizes it as an expert in that work would. Required for money, security, migrations, more than a few files, and new pages, features, emails or visual pieces. A small fix outside those (one or two files): re-read your own diff against the request and run its one test.
4. **Fix and check again**, then report what is still weak and what you could not check. "Done" still means checked on the live site and app.

Size the effort to the job: a small fix takes minutes, not an hour. This changes how you check, never what you build.
