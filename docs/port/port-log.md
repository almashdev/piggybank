# The reference platform port log

Each time the reference platform ships, the fixes that belong to the shared platform are ported here and this log says through which the reference platform commit. Read it first the next time: port only what the reference platform changed after the commit below.

**Ported through the reference platform origin/main `ac859ff3` (2026-11-24): hotfix 3420, hotfix 3430 and release 49.** Before this: release 48 (`docs/changes/*r48*`, `docs/port/progress.md`).

## 2026-12-04 port, kit 0.2.1, round 5 and round 6

**Kit 0.2.1 vendored from the platform repo main `ead64df` (`packages/kit/VENDORED_FROM`; it replaces kit 0.2.0). Round 5 follows the reference brands' commits `ee0a62f` and `2515e3a`. Round 6 read the reference platform origin/r50-hotfix2, brand side only.** Branch `port-dec4` (platform REQ-049, REQ-056, REQ-046).

| Item | Here |
|---|---|
| Kit 0.2.1 re-vendor (REQ-181, REQ-182) | done: `packages/kit` (file modes kept); nothing broke |
| REQ-181, REQ-182 owner names never public | done: the kit SEO audit in the smoke run fails a public page or sitemap file that names an owner; `emails/check.mjs` runs kit `privateName` over every rendered email |
| Site errors: the server's errors and real browser crashes kept, one quiet crash To do per error signature, closed after 24 quiet hours (4701, 5052) | done: migration `0042_self_heal.sql` (`app.site_error_log`, `app.crash_todos_sweep`), `src/instrumentation.ts` `onRequestError`, crash beacon `client_error` in `src/app/api/track/route.ts` sent by `StaleBuildListener` (`src/lib/client-error/Recover.tsx`); the kit `serverErrorRow` does not mask, so emails and phone numbers are masked in `onRequestError`, in the beacon route and in `app._site_error_mask`; the path must be a site path of at most 300 characters; at most 10 an hour per address (`app._rate`); a refusal written for a person (42501) is not logged |
| Self-healing on the in-process minute tick (TICK=on): reports, run again once, engine, escalation once, money never (4800, 4801) | done: same migration, `healStep` in `src/server/jobs.ts` (after every tick, also `/api/tick`), `app.heal_tick_report`, `app.job_heal`; database fixes only, because PiggyBank has no heal agent on its own server (restart, rollback, certificates and disk fixes left out); card, issuer, top-up, ledger, payout, concierge and licence names count as money (`app._heal_is_money`), `app._heal_run_action` refuses them |
| Admin > Self-healing and the site errors of the last 3 days | done: `src/app/admin/self-healing/page.tsx`, `src/server/actions/heal.ts`, Admin menu link, door entries (`self_healing`, `site_errors`, `heal_resolve`, `heal_save_fix`, `heal_toggle`); Admin guide section, content `0044` |
| The Admin's quiet inbox: at once only when chosen, 3 an hour, the rest in one 07:00 email (5051, 5063) | done: same migration (trigger on `pb.notification_outbox` by `code`), `admin_digest` email in PiggyBank's own theme (`emails/src/templates.ts`, `emails/catalogue.json`), jobs `admin_digest` and `crash_sweep`, Settings > **Emails to you** (`src/app/admin/settings/page.tsx`) |
| Connector tools site_errors, site_health, heal_status | n/a: no Admin connector in this build |
| REQ-178 one-tap new terms at sign-in (c5819ba7, 936d6d5b, de5a91bb) | done: cardholders already had the one-tap terms gate (`src/app/account/page.tsx`); team members who signed an earlier staff agreement get **Accept new terms** at their next sign-in (`src/app/staff/layout.tsx`, `src/app/staff/agreement/page.tsx`), migration `0043_staff_new_terms_one_tap.sql`; REQ-172, 173, 174 in the same commit: n/a, car rental only |
| REQ-186 drawn e-signatures, REQ-671 signing can always finish (cf122abc, ab761556, 265bd8d6, a48720ca, f7ceb063, ba7d1b3f, 234ea490) | done for the one agreement PiggyBank has (the staff agreement): drawn signature plus typed name in one form post (`src/components/signature-pad.tsx`), a typed name alone refused, the drawing kept and shown, migration `0043`. Not ported: the ID comparison (non-KYC: no ID image is ever held) and a signed PDF job |
| REQ-118 SES and the server switch | n/a: PiggyBank has its own SES account and server already |
| REQ-148, REQ-167 sitemap fails loudly naming the file, only live pages (82b2e135, 41509923, 256286a7, ce19dbbe, 460da11c, ad1e961e, ee7f4cfc, ddfd7354, ebdc4ceb, 21dd81f3, d7eeb4d2, 1e590917, 534dac76) | done: `src/lib/sitemap-guard.ts` keeps the file and the reason in the site errors besides the 503 and `x-pb-reason` (`src/app/sitemap.xml/route.ts`, test `src/lib/sitemap-guard.test.ts`); only live pages were listed before (quality gate, closed game, empty hubs and reviews stay out). The stored-row sitemap and its job: n/a, one small file here |
| REQ-542 read failures into site errors | done: a public read that fails (last good copy or fallback shown) is one site error a minute per read (`src/server/public.ts`); every other read failure throws and `onRequestError` keeps it |
| REQ-165 refused Google sign-ins into site errors | n/a: no Google sign-in in this build |
| REQ-667, REQ-612, REQ-680 crawler Busy 503 and 410 | n/a: no render gate (no Busy 503 for any page) and no retired page classes |
| REQ-166 one Not opened alert per request | n/a: no unopened-alert escalation per salesperson; `app._alert` raises one alert per event |
| REQ-180 test and suppressed addresses never mailed | not needed: the outbox guard from kit 0.1.2 covers it |
| REQ-151, REQ-152, REQ-541, REQ-707, REQ-154 | waits for kit 0.2.x (port lead thread) |
| Types | n/a: this repo has no `db:types` script and no generated database types; the schema marker is `src/lib/schema-marker.ts` (`0044`) |
| Smoke fixes (baseline, found on the way) | the social queue lists 45 days ahead and the smoke generated posts two months out, so it failed from December 1; it now generates next month. The Turnstile test keys need a call to Cloudflare: this build machine has no route to it, so the smoke ran with a local stand-in for that one call (outside the repo). New smoke checks: Admin > Self-healing opens; a crash beacon is masked and a bad path is dropped |
| Checks (2026-12-04, once at the end) | text check, learn check, copy check (198 files), migration guard (44 files, 14 compared with origin/main), emails (47 templates) passed; eslint and `tsc` clean; unit tests 132 passed, kit unit tests 312 (308 passed, 4 skipped, 0 failed); DB suite on a fresh database 619 assertions, 0 failed; build passed; smoke, SEO audit and end-to-end 375 passed, 0 failed; `npm audit --omit=dev` 0 vulnerabilities; the native app job (typecheck, 4 tests) passed; gitleaks not run (not installed) |

## 2026-11-25 port, round 4 (academy visuals and jokes, calendar invites, calls, townhall slides)

**Round 4 ported the reference platform origin/r50-int `adb3c5c2` (4000 to 4002, 4201, 4510 to 4513, 4600, 4620, 5000, 5010, 5011) and the owner's joke rule of 2026-11-24, 2026-11-25.** The kit (vendored from the platform repo, kit 0.1.8, `packages/kit/VENDORED_FROM`) now has the academy visuals (`learn/visuals.tsx`, `learn/icons.ts`, the See it check, pictures of 150 KB or less) and the joke rule in `learn/content.ts` (optional, written for its own question, never shared, under 90 characters).

| Item | Here |
|---|---|
| Academy: a See it visual in every section (4201) | done: every section (6) ends with a See it lesson: a simple SVG flow, Do and Do not pairs and an icon list, each with alt text, in this brand's colours through the portal tokens; content migration `0041_learn_content.sql`. No annotated screen yet: those need webp captures of the running build (150 KB or less, checked by `learn check`), added when the build runs. |
| Academy jokes per question (owner rule 2026-11-24) | done: the shared pool is gone; 5 of 30 questions have a wrong, light answer written for that question (about one in three, none on safety, legal, money, ID or damage). |
| Calendar invites, in-site calls, townhall slides (5000, 5010, 4600, 4620) | n/a here: PiggyBank stays out of the hub by rule (no membership, no data), so its staff are not in the hub's weekly meeting, and the build has no staff meeting or interview calls of its own. |
| Owner/supplier step pipeline, check-ins, connector tools | n/a. |
| Checks | `learn check` passed; vendored learn unit tests 9 passed. |

## 2026-11-25 port, round 3 (Guide me)

| Item | Here |
|---|---|
| Guide me (engine, button, preference, runs, step files) | done: the kit's `guide-me/` vendored (`packages/kit/VENDORED_FROM`), `0039_guide_me.sql` (kit `sql/guide-me.sql.tmpl` on `pb.staff`, no table grant, the three functions on the pinned list), `/api/guide-me` (staff, or `?as=holder`), the coach in the staff side menu for every role and on the cardholder home, three step files with their `data-guide` anchors (`ActionForm` and `Do` take a `guide` name for their button), checked by `src/features/guide-me/flows.test.ts`; `docs/guide-me-coverage.md`. DB suite on a fresh database: all pass. |
| Report a bug (kit module), card processor seam | pending: the kit's bug-report and payments modules come with the next full re-vendor; the staff bug page is this build's own. |

## 2026-11-25 port, round 3 (investor portal, academy, sweeps)

**Round 3 ported the reference platform origin/r50-investor-docs `609d10db` (4300, 4301), origin/main `424b8e28` (300 ms), `243ac107` (disabled hints) and `a810549a` (4200: academy jokes), 2026-11-25.** The kit (vendored, `packages/kit/VENDORED_FROM`) now has `investor/` with `sql/investor-portal.sql.tmpl` and its SQL test, the academy joke check in `learn/content.ts`, and `disabledHint` on the `ui/Act.tsx` button.

| Item | Here |
|---|---|
| Investor portal: Documents library and What's new for investors (4300, 4301) | done: migration `0038_investor_portal.sql` (kit `sql/investor-portal.sql.tmpl`), `/investor` (sign-in by a one-time emailed link, dashboard, **Documents**, **Updates**), Admin > **Investors** (documents and people), emails in PiggyBank branding (sign-in link, invitation, New document / New version once per version to every active investor), portal notices, PDFs (under 20 MB, read from their bytes) through 5-minute signed links, decks as https links, versions kept, hide and show. What's new for investors from `src/content/deck-updates.json` with the deny list (no sister business, vendor, cost or build talk). Emails go through `app.email_queue`, audit rows through the hash chain. Owner step: `FILE_LINK_SECRET` (32 characters or more) in the server env, or documents do not open. The ready documents (`investor-docs/PiggyBank/`) are not committed (the repo is public and there is no safe local seed path): an Admin uploads them in the Documents section after deploy. |
| Monthly check-in visits for long rentals (4000 to 4002) | n/a: only another brand (another brand) and another brand have long rentals. |
| Academy: one joke option per question (4200) | done: every quiz question has one funny wrong option (`joke`, its index; `learn check` refuses a question without one), content migration `0040_learn_content.sql`. |
| Academy: a visual (See it lesson) in every section (4201) | pending: needs screenshots of the live screens (a running build); the scenes already take an image. |
| Admin connector read tools (3870, 3871) | n/a: no Admin connector in this build. |
| Every disabled button has a hint (site-wide) | done: every disabled button in `src` says why (one moment while it works, or what to do first); the kit `Act` button takes `disabledHint`. Left to the helper doing them: the card pages, Report a bug and Guide me. The prize games keep their own state. |
| Every animation at or under 300 ms (site-wide) | done: every UI transition and animation at or under 300 ms, line draws included; ambient loops (spinners, skeleton shimmer, marquees) and the prize games keep their own timing. |
| another brand photo pipeline (renders, gate, retries) | unchanged (see round 2). |

## 2026-11-24 port, round 2 (the rest of release 50)

Read through the reference platform origin/main `376600b3`. Nothing changed here this round: PiggyBank takes no card payments (no Stripe in the build) and has no payouts; its vendored kit predates the card processor seam, so the kit's Report a bug, Guide me and photo modules come with its next re-vendor. Pending (next pass): Guide me step files for its portals, Report a bug, the academy upgrades, the investor Documents library (r50-investor-docs `609d10db`), the disabled-button hints and the 300 ms animation sweep.

## 2026-11-24 port (hotfix 3420, 3430, R49)

- CSP and Stripe domains: Stripe.js frames on `*.js.stripe.com`, Link on `link.com`, and the Permissions-Policy payment grant, in the vendored kit `security/csp.ts` (kept in step; no Stripe page on this site). A kit patch note is in `packages/kit/VENDORED_FROM`; the same change goes upstream in the platform repo.
- Squish and wrap: No change: its `.tiles` grid is `auto-fit` (9.5rem) and already stacks on a 320px phone.
- Portal gates before streaming (a `loading.tsx` must not turn a redirect or a 404 into a 200): checked, already in place from the November HTTP status rule (portal layouts gate sign-in above the boundary; no `loading.tsx` above a public page that can 404 or redirect). The investor gate (R49) has no counterpart here.
- Security definer `search_path` ending in `pg_temp`: migration `db/migrations/0037_definer_search_path.sql` and its DB test (`docs/changes/0037_definer_search_path.md`).
- Types: `src/lib/db/types.ts` regenerated from the migrated schema after the new migration (the schema marker is in it); regenerate it with every migration.
- Date fields are native inputs, so the portalled-date-picker and typed-day fixes do not apply.
- Skipped, the reference platform-only: offers and their hold and pay rules, deposits on cars, fleet and tolls, field jobs, gift cards (3600), the renter e-Transfer wording, RBC specifics, the Cloudflare Worker upload path (BR-3), the connector tools (`stripe_find_payments`, `etransfer_check`) and the reference platform notification map (`scripts/notification-map.json`).
- Not ported yet, needs its own release (per-business design: the roles that report and decide, the payable it settles, the screens, emails and notices, the guides): the **Renter sent an e-Transfer / Check e-Transfer** report flow (3610) and the **Finance dashboard with bank import and matching** (3480). The kit's `app.manual_payment_record` (finance and admin limits) and `payment_unlinked_resolve` (linking a processor payment that no reference knows) already exist in every build that has the kit payments template.
