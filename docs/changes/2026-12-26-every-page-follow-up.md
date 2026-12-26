# Every page offered: what the independent review found

REQ-089 and REQ-112 (platform REQ-134). No migration.

- The bot shield still answered 403 to a search engine on every coin and place page, because of the old setting SEARCH_SCOPE. The setting is gone: a search engine may read each public page, private pages stay closed.
- `/sitemaps/places.xml`, an address of the old site map, moves for good to `places-1.xml`.
- A short coin name stands in a title only when one coin has it. The description names the place as the title does. No two of the 3,250 places share a title.
- A page title never cuts the name of its place (kit 0.98.1).

Test: tests/lint/smoke.mjs opens one page of every kind of site map file as a search engine, src/lib/seo-grid/grid.test.ts, crypto.test.ts.
