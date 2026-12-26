# 0114: every page is offered to search (REQ-089, platform REQ-112)

- Every page that answers says index, names itself as canonical and is in one sitemap file: every coin, reason, feature, use, kind of spending and comparison, in every place where the card is offered. Before, only pages with 8 sourced facts, countries and pages with no place were offered.
- What is missing is left out of the page. Admin, SEO and facts, still lists it.
- Out of search as before: what is switched off, places where the card is not offered, synonyms. A coin or a town listed twice has one page; the second address moves to it.
- Titles are 20 to 60 characters and one of a kind.
- Sitemap files come strongest first, are worked out from their number, and keep the last good list when a read fails.
- Settings gone: seo_quality_gate, seo_index_spend, seo_index_topup, seo_index_compare, seo_category_min_payments, seo_category_days.

Migration: 0114_every_page_offered.sql. The release before it keeps working: "indexable" stays in the answer, always true.
Test: db/tests/06_seo.sql, src/lib/seo-grid/*.test.ts, tests/lint/smoke.mjs part 3.

## For staff
- Every page of the site is offered to Google now. The list Facts still missing says which pages can say more.
