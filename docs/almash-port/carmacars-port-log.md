# CarmaCars port log

Each time CarmaCars ships, the fixes that belong to the shared platform are ported here and this log says through which CarmaCars commit. Read it first the next time: port only what CarmaCars changed after the commit below.

**Ported through CarmaCars `carmacars/carmacars` origin/main `ac859ff3` (2026-11-24): hotfix 3420, hotfix 3430 and release 49.** Before this: release 48 (`docs/changes/*r48*`, `docs/almash-port/progress.md`).

## 2026-11-25 port, round 4 (academy visuals and jokes, calendar invites, calls, townhall slides)

**Round 4 ported CarmaCars origin/r50-int `adb3c5c2` (4000 to 4002, 4201, 4510 to 4513, 4600, 4620, 5000, 5010, 5011) and the owner's joke rule of 2026-11-24, 2026-11-25.** The kit (vendored from the almash repo, kit 0.1.8, `packages/kit/VENDORED_FROM`) now has the academy visuals (`learn/visuals.tsx`, `learn/icons.ts`, the See it check, pictures of 150 KB or less) and the joke rule in `learn/content.ts` (optional, written for its own question, never shared, under 90 characters).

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

**Round 3 ported CarmaCars origin/r50-investor-docs `609d10db` (4300, 4301), origin/main `424b8e28` (300 ms), `243ac107` (disabled hints) and `a810549a` (4200: academy jokes), 2026-11-25.** The kit (vendored, `packages/kit/VENDORED_FROM`) now has `investor/` with `sql/investor-portal.sql.tmpl` and its SQL test, the academy joke check in `learn/content.ts`, and `disabledHint` on the `ui/Act.tsx` button.

| Item | Here |
|---|---|
| Investor portal: Documents library and What's new for investors (4300, 4301) | done: migration `0038_investor_portal.sql` (kit `sql/investor-portal.sql.tmpl`), `/investor` (sign-in by a one-time emailed link, dashboard, **Documents**, **Updates**), Admin > **Investors** (documents and people), emails in PiggyBank branding (sign-in link, invitation, New document / New version once per version to every active investor), portal notices, PDFs (under 20 MB, read from their bytes) through 5-minute signed links, decks as https links, versions kept, hide and show. What's new for investors from `src/content/deck-updates.json` with the deny list (no sister business, vendor, cost or build talk). Emails go through `app.email_queue`, audit rows through the hash chain. Owner step: `FILE_LINK_SECRET` (32 characters or more) in the server env, or documents do not open. The ready documents (`investor-docs/PiggyBank/`) are not committed (the repo is public and there is no safe local seed path): an Admin uploads them in the Documents section after deploy. |
| Monthly check-in visits for long rentals (4000 to 4002) | n/a: only Ajar (EJAR) and Boook have long rentals. |
| Academy: one joke option per question (4200) | done: every quiz question has one funny wrong option (`joke`, its index; `learn check` refuses a question without one), content migration `0040_learn_content.sql`. |
| Academy: a visual (See it lesson) in every section (4201) | pending: needs screenshots of the live screens (a running build); the scenes already take an image. |
| Admin connector read tools (3870, 3871) | n/a: no Admin connector in this build. |
| Every disabled button has a hint (site-wide) | done: every disabled button in `src` says why (one moment while it works, or what to do first); the kit `Act` button takes `disabledHint`. Left to the helper doing them: the card pages, Report a bug and Guide me. The prize games keep their own state. |
| Every animation at or under 300 ms (site-wide) | done: every UI transition and animation at or under 300 ms, line draws included; ambient loops (spinners, skeleton shimmer, marquees) and the prize games keep their own timing. |
| EJAR photo pipeline (renders, gate, retries) | unchanged (see round 2). |

## 2026-11-24 port, round 2 (the rest of release 50)

Read through CarmaCars origin/main `376600b3`. Nothing changed here this round: PiggyBank takes no card payments (no Stripe in the build) and has no payouts; its vendored kit predates the card processor seam, so the kit's Report a bug, Guide me and photo modules come with its next re-vendor. Pending (next pass): Guide me step files for its portals, Report a bug, the academy upgrades, the investor Documents library (r50-investor-docs `609d10db`), the disabled-button hints and the 300 ms animation sweep.

## 2026-11-24 port (hotfix 3420, 3430, R49)

- CSP and Stripe domains: Stripe.js frames on `*.js.stripe.com`, Link on `link.com`, and the Permissions-Policy payment grant, in the vendored kit `security/csp.ts` (kept in step; no Stripe page on this site). A kit patch note is in `packages/kit/VENDORED_FROM`; the same change goes upstream in the platform repo.
- Squish and wrap: No change: its `.tiles` grid is `auto-fit` (9.5rem) and already stacks on a 320px phone.
- Portal gates before streaming (a `loading.tsx` must not turn a redirect or a 404 into a 200): checked, already in place from the November HTTP status rule (portal layouts gate sign-in above the boundary; no `loading.tsx` above a public page that can 404 or redirect). The investor gate (R49) has no counterpart here.
- Security definer `search_path` ending in `pg_temp`: migration `db/migrations/0037_definer_search_path.sql` and its DB test (`docs/changes/0037_definer_search_path.md`).
- Types: `src/lib/db/types.ts` regenerated from the migrated schema after the new migration (the schema marker is in it); regenerate it with every migration.
- Date fields are native inputs, so the portalled-date-picker and typed-day fixes do not apply.
- Skipped, CarmaCars-only: offers and their hold and pay rules, deposits on cars, fleet and tolls, field jobs, gift cards (3600), the renter e-Transfer wording, RBC specifics, the Cloudflare Worker upload path (BR-3), the connector tools (`stripe_find_payments`, `etransfer_check`) and the CarmaCars notification map (`scripts/notification-map.json`).
- Not ported yet, needs its own release (per-business design: the roles that report and decide, the payable it settles, the screens, emails and notices, the guides): the **Renter sent an e-Transfer / Check e-Transfer** report flow (3610) and the **Finance dashboard with bank import and matching** (3480). The kit's `app.manual_payment_record` (finance and admin limits) and `payment_unlinked_resolve` (linking a processor payment that no reference knows) already exist in every build that has the kit payments template.
