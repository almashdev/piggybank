# CarmaCars port log

Each time CarmaCars ships, the fixes that belong to the shared platform are ported here and this log says through which CarmaCars commit. Read it first the next time: port only what CarmaCars changed after the commit below.

**Ported through CarmaCars `carmacars/carmacars` origin/main `ac859ff3` (2026-11-24): hotfix 3420, hotfix 3430 and release 49.** Before this: release 48 (`docs/changes/*r48*`, `docs/almash-port/progress.md`).

## 2026-11-25 port, round 3 (Guide me)

| Item | Here |
|---|---|
| Guide me (engine, button, preference, runs, step files) | done: the kit's `guide-me/` vendored (`packages/kit/VENDORED_FROM`), `0039_guide_me.sql` (kit `sql/guide-me.sql.tmpl` on `pb.staff`, no table grant, the three functions on the pinned list), `/api/guide-me` (staff, or `?as=holder`), the coach in the staff side menu for every role and on the cardholder home, three step files with their `data-guide` anchors (`ActionForm` and `Do` take a `guide` name for their button), checked by `src/features/guide-me/flows.test.ts`; `docs/guide-me-coverage.md`. DB suite on a fresh database: all pass. |
| Report a bug (kit module), card processor seam | pending: the kit's bug-report and payments modules come with the next full re-vendor; the staff bug page is this build's own. |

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
