# 0089: which facts the public pages wait for (REQ-070)

- `app._seo_missing()` lists what is missing: company settings that are empty, coins the card takes whose pages are off, coin, route, fees and compare pages with too few facts, and no card to compare with. Each row says where to enter it.
- SEO and facts (`/admin/seo`) shows the list at the top. Each missing label opens the fact form already filled.
- `app.job_seo_missing()` keeps one Admin To-do open while the list is not empty. It runs once a day and after each change on that page. Closed by hand, it stays closed for 30 days. It closes by itself when nothing is missing.
- Backward compatible: new functions and one new key in an Admin read.

Test: db/tests/89_missing_facts.sql.
