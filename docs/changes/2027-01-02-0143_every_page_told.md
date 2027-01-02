# 0143: every page is offered and told (REQ-086, REQ-073)

- `pb.page_offer` keeps how far the coin, place, spend and compare pages were told to Bing and the engines that share its notices. The job `offer_pages` runs every hour and sends at most `indexnow_daily_max` a day. A refusal waits a day; three in a row open a To do.
- `app.indexnow_own` puts the site's own pages in the queue when they are new or their content changed.
- The notice key is made from the site's address when the setting is empty. Staging tells nobody.
- The crawler watch opens a To do when Google reads far fewer pages than before.
- New pages: `/answers` and ten questions, on the site and in the app. Pages that held themselves back from search no longer do (docs/seo/gap-matrix.md).
- New code, not ported: the walk over the grids. The reference has too few pages to need one.
- Seen by: Admin, SEO and facts (two tiles), site and app. Older image on this schema: works, it does not call the new functions.
- Test: `db/tests/99_zzzzzzzzzz_every_page_told.sql`. Schema marker 0143.
