# SEO gap matrix (REQ-086, Jan 2 2027)

Every page type and search feature of the reference platform against this site. "Built" means in the code and tested; the site itself is not live on our server yet, so nothing here was read by a search engine.

## Page types

| Type | Here | State |
|---|---|---|
| Place pages | `/in/<place>` | built |
| Service by place | `/crypto/<coin>/.../in/<place>`, `/spend/.../in/<place>` | built |
| Entity pages | `/crypto/<coin>`, `/spend/<coin>/<network>`, `/top-up/<coin>/<network>/from/<wallet>` | built; the wallet pages wait for an Admin to list a wallet |
| One page per question | `/answers`, `/answers/<question>` | **new Jan 2**: ten questions, live figures from settings |
| Guides | `/guides`, `/guides/<slug>` | built, dated from their words |
| Comparisons | `/compare/coins/...`, `/compare/networks/...`; `/compare/<card>-vs-piggybank`, `/alternatives/<card>` | built; the card pages wait for an Admin to list a card with sourced facts |
| Reviews | `/reviews` | built; real reviews only, and the page says so while there is none |
| Price pages | `/fees`, `/tiers` | built; cash machine fees wait for the issuer |
| Main search pages | `/non-kyc-crypto-card`, `/virtual-crypto-card`, `/crypto-debit-card`, `/physical-card`, `/licensing` | built |
| Best-of list | none | not built: needs sourced facts about other cards |
| Apple Pay and Google Pay page | none | not built: the issuer has not confirmed it |
| Languages | English only | not needed now: the issuer agreement and the terms are in English |
| News or blog | `/guides` | not built on purpose: written pages are guides, with a date that moves only with the words |

## Search features

| Feature | Where | State |
|---|---|---|
| Sitemaps by family | `/sitemap.xml`, `src/app/sitemaps/[file]` | built; Jan 2: answers, guides and roles with their true dates |
| Structured data | Organization, WebSite, Breadcrumb, FAQ, Article, reviews | built |
| Internal links | menu, footer, "What you get" bar, links between families | built; the smoke test checks three clicks from home |
| Search Console sync | `src/server/jobs.ts`, `db/migrations/0061` | built; waits for the owner's sign-in. Jan 2: guides and answers are inspected too |
| IndexNow (Bing and others) | `src/server/jobs.ts`, `0143` | Jan 2: needs no setting, the key comes from the address; grid pages are told too, 10,000 a day |
| Quality gate | `0117`, Admin, SEO and facts | lists missing facts; holds no page back |
| Copy lint, title and description checks | `tests/lint/copylint.mjs`, the SEO audit | built |
| `llms.txt`, `llms-full.txt` | `src/server/llms.ts` | built; Jan 2: answers first, guides in full as markdown |
| Share images | `/og` | built |
| Crawler watch | `app._crawl_problems` | Jan 2: also says when Google reads far fewer pages |

## Every page is offered (owner, Jan 1)

Held back before Jan 2 and now offered: `/reviews` with no review, `/play` with no draw, `/spend` with no coin, `/compare` with no card, `/guides`, and the main search pages with missing facts or with the concierge off. `src/features/site/offered.test.ts` fails when a page holds itself back.

Still out of search, on purpose: pages that do not exist or are switched off (404), places where the card is not offered (the page says so), second spellings of one page, site search, unsubscribe, the status email form, and everything behind a sign-in.

Robots: Googlebot, Bingbot, Brave's crawler and the AI crawlers are let in. Brave takes no list of pages: it finds them by links.

## The list for being found (platform REQ-151)

| Point | State |
|---|---|
| Open to search and AI crawlers | built |
| Sitemaps accepted in Search Console and Bing Webmaster | waits for the live domain and the owner's sign-in |
| Bing told of new and changed pages with no setting to forget | built; first real answer comes once live |
| Facts as structured data, `llms.txt`, `llms-full.txt` | built |
| Listings | waits for the live site; the free and honest ones are in `keywords.md`, section 7 |
| Weekly check of search and AI answers (platform REQ-153) | not built here: the platform's check does not read a standalone brand |
