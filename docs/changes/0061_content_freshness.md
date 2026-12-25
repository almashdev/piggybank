# 0061: content freshness (platform REQ-110, PiggyBank REQ-073)

- Stale winners: a page with 3 or more Search Console clicks in 28 days and no content change for 180 days joins `pb.gsc_rewrite_queue` with reason `stale`. The check constraint and `app.gsc_sync_finish` accept the reason; `/staff` Search Console says why in words (`rewriteReasonText`).
- Not done: PiggyBank has no table of written pages with a change date (grid pages are generated, guides are seeded), so there is no `app.content_touch` trigger and `app.gsc_sync_begin` sends no `content_dates`. No page is flagged stale until such a table exists.
- Kit 0.44.2. Test: db/tests/61_content_freshness.sql.
