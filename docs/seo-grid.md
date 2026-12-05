# SEO grid (almash REQ-071)

Address grammar: `/spend/<coin>/<network>[/for/<use>][/in/<place>]`, plus `/compare/<a>-vs-<b>` and `/alternatives/<card>` with the same optional parts. Code: `src/lib/seo-grid/{dims,places,grid,text}.ts`, routes under `src/app/(site)`, sitemaps in `src/app/sitemaps/[file]`, `/sitemap.xml` is an index (50,000 URLs a file).
Places come from the kit `world-places` data (vendored). Pages render on demand.
Gates: a variant is indexable only when its base page passes the gate, its use case is one of the 5 uses, its category is evidenced and its place is reviewed. Categories are decided by the database (`app.seo_evidenced_categories`, migration 0049): 3 settled card payments in the category over 90 days (settings `seo_category_min_payments`, `seo_category_days`), cached an hour, no amounts or people leave the database. Places: `REVIEWED_PLACES` in `dims.ts`, empty until the issuer's list of countries arrives; add each slug with its source named. Everything else is served noindex, follow. Places the card does not serve say "coming soon".
No claims of legality, anonymity or best-of in copy; the copy check enforces it.
