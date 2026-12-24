# 0076: public site figures, places without the card, dated guides (REQ-004, REQ-070, REQ-073, REQ-082)

- `app.site_public()` is the one read behind every number on the public site: the top-up fee, tiers, points, limits, Vault numbers, coins and networks, decline reasons and published promises. No page types a price.
- Setting `card_restricted_places` (Settings, group Card) lists the places where the card is not offered. Default: Cuba, Iran, North Korea, Syria, Crimea with Sevastopol, Donetsk and Luhansk. Their pages say so, are noindex and leave every list and sitemap.
- `pb.site_guide` holds eight written articles, read by `app.site_guides()`. The kit's `app.content_touch` trigger moves an article's date only when its words change. `gsc_sync_begin` now sends `content_dates`, so an article that still gets clicks and has not changed for 180 days joins the rewrite queue.
- The advice for a shop kind the card does not support no longer names a list that does not exist.
- Backward compatible: new objects, one setting, one added key in the sync answer.
- Test: `db/tests/76_public_site.sql`. Schema marker 0076.

## For staff
- Prices on the website follow the tier table and the settings within a minute.
- To stop or start offering the card in a place, edit "Places where the card is not offered".
