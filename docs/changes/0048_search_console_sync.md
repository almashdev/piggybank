# 0048: Search Console sync (platform REQ-068)

PiggyBank sent IndexNow (0005) but nothing read Search Console and there were no Search Console tables. Migration 0048 adds them (schema pb, as the kit's `gsc` template, plus the token vault helpers as internal functions) and the daily read, as the reference platform and another brand have it.

- Database: `app.gsc_sync_begin` (one sync a day, one attempt an hour; the pages inspected are this site's fixed and gated sitemap paths), `app.gsc_sync_finish` (page and query figures, URL inspection, pages worth writing again, an admin-only alert when Google refuses), `app.gsc_connect` (Admin only, token to the vault). The door gets `admin_read:gsc` and `admin_do:gsc_disconnect`. Two settings: `gsc_sync_on`, `gsc_inspect_max`. The token helpers are internal (`app._gsc_token`, `app._gsc_token_set`): the web role cannot call them.
- Site: `src/integrations/search`, the `gsc` tick job (every 30 minutes; the database allows one sync a day), `/admin/seo` shows the figures, with `connect` and `callback` routes.
- Owner step: add `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` to the server, add `https://piggybank.cards/admin/seo/callback` as a redirect address, turn on the Search Console API, then press Connect on `/admin/seo`. The vault exists on [platform] server only.
- Tests: `db/tests/40_gsc_sync.sql`; the pinned lists in `db/tests/02_security.sql` (callable functions, door entries 162). The vault part is not testable on the local stack: the test checks the link stays unchanged without a vault.
