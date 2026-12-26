# PiggyBank SEO pages (programmatic)

> Dec 26 2026: the quality rule and the stages below are history. Every page that answers is offered to search; see `docs/seo-grid.md`.

Crypto card (piggybank.cards), standalone build. Not local: pages answer "pay for <merchant> with <coin>", "spend <coin> on <network>", "use crypto to pay in <country/city>" and card comparisons. Financial and regulated topic: the gate is stricter than any other platform site.

Read first: `docs/handoff/SEO_STRATEGY.md` in the platform repo (shared approach, the shared place set in `@almash/kit/places`, the shared generator `@almash/kit/seo-pages`, cross-site linking rules, the totals of every business).

| | |
|---|---|
| Addressable URLs | 261.7 million |
| Launch sitemap | 1,780 URLs (coin, network, comparison and top-up pages; no Ontario rule (not local)) |
| Quality rule | Index only facts the issuer approves and transaction evidence proves (merchant pages need 3 or more successful cardholder payments in 90 days); country pages only where the card is offered, with reviewed facts; no legality or identity-check claims ever generated; else noindex. |
| First family ships in | R1 (PB1, PB6, PB8); R2 merchant pages |

## 1. Page families

**Dimensions.**

| Dimension | Examples | Size | Source |
|---|---|---|---|
| Coin | USDT, USDC, BTC, ETH, SOL, TRX | 50 | Only coins the card accepts are on |
| Network | TRC20, ERC20, Solana, Base, BEP20 | 15 (150 valid coin pairs) | Issuer top-up list |
| Merchant | subscription, travel, gaming, software, marketplaces | 5,000 | Only merchants with transaction evidence are indexable |
| Merchant category | streaming, airlines, hotels, ride-hailing, groceries | 500 | Card network category codes |
| Country | where the card is offered | 250 | Issuer list |
| City (travel) | world cities over 15,000 people | 26,000 | GeoNames cities15000 |
| Wallet / exchange (top-up source) | self-custody wallets and exchanges | 60 | Fixed list |
| Other card (comparison) | other crypto cards | 40 | mig `0522` wording |

Places are countries (250) and world cities over 15,000 people (about 26,000, GeoNames cities15000, CC BY 4.0); PiggyBank vendors its own copy (standalone rule), from the same kit release.

**Families and counts.** "Addressable" means the URL grammar can answer it (a valid combination of real terms and real places). Combinations that make no sense (for example "pay with SOL on TRC20") are excluded by a valid-pairs table, not counted.

| ID | Family | URL pattern | Math | Addressable URLs |
|---|---|---|---|---|
| PB1 | Spend a coin / coin on network | `/spend/<coin>, /spend/<coin>/<network>` | 50 + 150 | 200 |
| PB2 | Merchant x coin | `/pay/<merchant>/with/<coin>` | 5,000 x 50 | 250,000 |
| PB3 | Merchant x coin x country | `/pay/<merchant>/with/<coin>/in/<country>` | 250,000 x 250 | 62,500,000 |
| PB4 | Category x coin x country | `/pay/<category>/with/<coin>/in/<country>` | 500 x 50 x 250 | 6,250,000 |
| PB5 | Travel city x coin / network | `/travel/<city>/with/<coin>, /travel/<city>/with/<coin>/<network>` | 26,000 x 50 + 26,000 x 150 | 5,200,000 |
| PB6 | Comparisons and alternatives | `/compare/<card>-vs-piggybank, /alternatives/<card>, /compare/<card>/for/<coin>` | 40 + 40 + 40 x 50 | 2,080 |
| PB7 | Merchant x coin x network x country | `/pay/<merchant>/with/<coin>/<network>/in/<country>` | 5,000 x 150 x 250 | 187,500,000 |
| PB8 | Top-up guides | `/top-up/<coin>/<network>/from/<wallet>` | 150 x 60 | 9,000 |
| | **Total addressable** | | | **261,711,280** |

**Honest read.** About 0.26 billion URLs are addressable; not billions. This is a financial product, so Google applies its highest trust bar, and a card page that says a merchant "accepts" it without evidence would be false. Merchant pages are indexable only with real transaction evidence; country pages only where the issuer offers the card and the facts are reviewed. Realistic indexed set: a few thousand pages. Claims about identity checks or legality per country are never generated; they come only from issuer-approved text.

Languages multiply later families once a language reaches 90% string coverage (the reference platform mig `2004` rule); they are not counted above.

**Launch slice (stage 1 sitemap).**

| Slice | What | URLs |
|---|---|---|
| PB1 | coins and valid coin-network pairs the card accepts (all 200 addressable; the accepted subset enters the sitemap) | 200 |
| PB6 | comparisons and alternatives (card level only) | 80 |
| PB8 | top-up guides for the 10 most used wallets x accepted pairs (estimated 150 x 10) | 1,500 |
| | **Launch sitemap total** | **1,780** |

## 2. How the pages are served

Read SEO_STRATEGY.md section 4 for the shared machinery; this section is what PiggyBank sets.

**Generated on demand, never pre-built.** Every family is one dynamic route that reads one SQL function (`public.seo_page(family, term_slug, place_id)` returning one JSON row, the reference platform `public.place_hub` pattern of mig `0095`). `generateStaticParams` returns nothing; `next build` makes no database call for these routes (the reference platform inventory row "Build without database timeouts"). A URL whose term, place or region is unknown or switched off answers 404 before the app renders (the reference platform `l/edge/scraper-guard.ts` `offMarketPlace`, here in the Node entry middleware).

**Cache layers (the reference platform cost guards, translated from the Worker to our Node + Caddy + Cloudflare free stack).**

| Layer | Rule for PiggyBank | the reference platform source |
|---|---|---|
| Cloudflare edge | One Cache Rule per programmatic prefix (`/spend/`, `/pay/`, `/travel/`, `/top-up/`, `/compare/`, `/alternatives/`): cache eligible, respect origin. Origin sends `Cache-Control: public, max-age=600, s-maxage=86400, stale-while-revalidate=604800` (1 day at the edge, 7 days stale-while-revalidate). Only plain GET, no query string, no session cookie, 200 without Set-Cookie | `l/edge/page-cache.ts` `PROGRAMMATIC`, `PROGRAMMATIC_TTL_S`, `PROGRAMMATIC_CC` |
| Origin page store | Rendered HTML gzipped on disk (`/data/piggybank/page-cache`), key = path + template epoch, 30 days, LRU-capped at 2 GB (about 100,000 pages at 20 KB); a miss renders once and stores in the background; concurrent misses for one path wait on one render | `l/edge/global-store.ts` (R2 store, `edge-pages/v1/`), mig `0670` |
| Stale on error | Any good public answer is kept 7 days under a stale key; a 5xx or a render slower than 4 s serves the stale copy with `x-edge-stale` | `page-cache.ts` `serveEdge`, `staleKeep`, `busyPage` |
| One DB read per page | Heavy facts precomputed: shared `geo.place_facts` (kit) and the business's own `seo_place_stats` (counts, medians, next dates) refreshed by pg_cron; `seo_links` and hub lists from a `public_read_cache` table up to an hour old | mig `0533_public_read_cache`, `0534` |
| Render cap | A semaphore of 2 concurrent programmatic renders per container; a crawler that finds it full gets 503 with `Retry-After: 120`; people wait their turn and are never refused | new (the Worker had per-request CPU limits instead) |
| Crawler pace | Hub spec 10.4: crawlers paced at 60 pages a minute per app in the Node entry (86,400 a day, about 2.6 million a month at most) | hub spec 10.4 |
| CPU guard | From 70% of the container's `cpus` quota averaged over 15 minutes, or 70% of the month's render budget (Program setting `seo_render_budget_month`, cache-miss renders counted), crawlers on programmatic paths get 503 `Retry-After: 86400` before render; the saved copy still serves people | mig `1860_r35g3_seo_loop` (usage degrade), `ch/11-03-crawl-scope.md` (70% guard) |
| Search scope | Program setting `search_scope` Full or Core, read without a deploy by robots.txt, the sitemaps, IndexNow and the Node entry (Core = the launch slice only; deeper paths disallowed and 403 to crawlers) | `l/edge/crawl-scope.ts`, `l/edge/bot-shield.ts`, `ch/11-03-crawl-scope.md` |

**Sitemaps.** `/sitemap.xml` is the index; the kit's `chunk()` caps a file at 50,000 URLs (the reference platform place files use 25,000 by primary key range, priority files 10,000; keep those sizes). All files at the root (Google reads an index only for files at or below its directory, the reference platform mig `0124`). Order in the index: `/sitemap-priority-1.xml` first (the launch slice and every page with Search Console clicks in the last 28 days), then fixed pages, then one file set per family and region: `/sitemap-pb-<family>-<region>-<n>.xml`. A sitemap lists only pages that pass the quality gate (section 3), are self-canonical and answer 200; `lastmod` is the page's own content date or the template epoch (`lastmod.ts`). Above 50,000 files, `/sitemap-index-<n>.xml` (the reference platform mig `0110`). Sitemaps are cached an hour and precomputed into `sitemap_files` (mig `0107`, `0109`). Search Console gets up to 500 sitemaps (kit `gsc-plan.ts`); robots.txt names the index files.

**IndexNow.** One key file per domain from Program settings; changed pages first (`indexnow_queue`, batch 100), then the sweep of gated sitemap URLs (batch 1,000, daily ceiling a setting, default 10,000 for a new domain), back-off 429 by Retry-After else 1 hour doubling to a day, 5xx 10 minutes doubling to 6 hours (the reference platform mig `0097`, `0124`, `0220`, `1101`, `1103`, `web/src/server/seo-job.ts`). Only gated, in-scope URLs are ever sent.

**Internal linking.**

- Hubs: `/spend` > `/spend/<coin>` > networks; `/pay` > categories > merchants; `/travel` > country > city.
- Merchant pages link their category, the coin pages and the top-up guide for the coin's most used network.
- No cross-links to the platform sites (PiggyBank is standalone, SEO_STRATEGY.md section 6).

Every page also gets breadcrumbs (BreadcrumbList), the kit `relatedLinks` block (at most 6, same hub first), and no page is deeper than 4 clicks from home (kit `clickDepth`, `tooDeep` in the audit). Links point only at pages that pass the gate (a noindexed page is never linked from an indexed page's body; it can be reached through on-site search).

**Canonical and duplicate rules.**

- Merchant names are used only to say what the searcher looked for (nominative use) with the not-affiliated sentence; no logos.
- PB3 and PB7 country pages whose facts equal PB2's 301 to PB2 (most merchants behave the same everywhere).
- Coin aliases (Tether, USDT) are synonyms with 301.

- Synonyms ("Also searched as"): a synonym term's URL answers 301 to its group's URL in one hop, is in no sitemap, and the group page lists the synonyms in a visible line (the reference platform `f/places/synonyms.ts` `alsoSearched`, mig `2402` section D). A synonym of a synonym is repointed by trigger.
- "near me", "best", "top", "top rated", "affordable", "local", "professional" never get their own URL: they are synonyms of the base page (Google already localises "near me"; separate pages would be duplicates).
- Query strings (sort, filter, page) never change the canonical; robots.txt disallows them on programmatic prefixes.
- Every page is self-canonical only when it passes the gate; a page below the gate carries `noindex, follow` and no canonical (kit `pageMeta`).

## 3. Quality gate

Google indexes pages that carry distinct, useful content. Mass-produced pages that only swap a place or keyword are what Google's scaled content abuse policy targets, and a manual action or a site-wide quality demotion hurts every page on the domain, including the money pages. So the addressable set (section 1) is a URL grammar, not a publishing plan: **a page enters the sitemap, IndexNow and the internal links only when it passes the gate below, and the indexed set grows only as fast as quality and Search Console evidence allow.**

Note on the reference platform: it ran with its quality gate off (`place_quality_gate`, mig `0095`) and later made every page indexable (mig `1100`), because every one of its place pages had live cars, prices and distances. It still needed the Core search scope to keep crawl CPU in check (`ch/11-03-crawl-scope.md`). PiggyBank starts on a new domain with little authority, so here the gate is **on** by default and is the only way into the sitemap.

**What makes each page unique (real data, never invented).** Every sentence comes from the database or a value computed for that page; a missing fact drops its sentence, never a filler line (the reference platform mig `1100` scaled-content rule, `features/seo/depth.ts`).

| Family | Page-specific data that must be on the page |
|---|---|
| PB1 | Accepted networks, minimum top-up, live network fee (7-day median), confirmation time, top-up limits and fees from the issuer's published schedule |
| PB2 | Payment success rate at that merchant from anonymised cardholder transactions in 90 days (3 or more), typical FX fee seen, the merchant's category, the top-up path with live fees |
| PB3 / PB4 / PB7 | Country facts only from issuer-approved text (availability, currency, FX); success rate in that country (3 or more transactions) |
| PB5 | Currency, FX cost seen by cardholders in that country, card network acceptance note from the issuer, ATM rules from the issuer schedule |
| PB6 | Our own fees and limits from the issuer schedule; not-affiliated sentence; no claims about the other card |
| PB8 | The wallet's real steps with the live network fee and confirmation time |

All families also carry: the writing kit text (250 to 600 words, banks written for PiggyBank, chosen per address by hash, the reference platform `features/kit/engine.ts`), FAQs answered with this page's own numbers (FAQPage JSON-LD only when at least 3 answers carry page data), reviews from customers in this place or region when there are real ones (never invented, never AggregateRating without `seo_rating_min_reviews` own reviews), and photos only when real and licensed for that subject.

**Minimum uniqueness rule (`app.seo_page_score`, computed when the page's facts change, stored with the page row).**

1. Data facts: at least **8** facts specific to this page (a fact shared by every sibling page in the family does not count).
2. Evidence: merchant and country pages need 3 or more successful cardholder payments in the last 90 days (aggregated, never per person); country families also need the country on the issuer's list and a reviewed fact set (`seo_country_reviewed`). Copy check refuses guarantees, legality statements and identity-check claims.
3. Text: kit text at least 250 words; near-duplicate check (MinHash over five-word shingles, 128 hashes) below 0.5 similarity to every sibling page in the same family and place ring; the CI test (`kit.test.ts` port) samples 10,000 addresses and fails above 1% near-duplicates (the reference platform measured 0).
4. No dead end: at least 3 indexed links out to related pages and a working lead form or booking action.

| Score | Page answers | Sitemap / IndexNow | Linked from indexed pages |
|---|---|---|---|
| Passes 1 to 4 | 200, `index, follow`, self-canonical | Yes | Yes |
| Fails any of 1 to 4 but the place and term exist | 200 for people, `noindex, follow`, no canonical | No | No |
| Region or term switched off, unknown place | 404 before render | No | No |
| Synonym | 301 to the group page | No | No |

Program settings (Admin > Settings > Search, Admin only, audited): `place_quality_gate` (on), `seo_min_facts` (8), `seo_merchant_min_tx` (3), `seo_country_reviewed` (per country, default false), `search_scope` (Core at launch), one index switch per family, one enable switch per region.

**Rollout (not a local business, so the Ontario-first rule does not apply; the stages below play the same role: smallest proven set first, expand on evidence).**

| Stage | What is in the sitemap | Go to the next stage when (Search Console, 28-day window) | When it does not hold |
|---|---|---|---|
| 1 | Launch slice: PB1, PB6, PB8 (about 1,780 URLs) | Indexed share 60% or more, impressions growing 4 weeks in a row, no manual action | Hold; rewrite striking-distance pages |
| 2 | PB2 merchants with evidence | Same conditions | Hold or pull back the lowest-scoring half |
| 3 | PB5 travel for countries where the card is offered; PB3, PB4, PB7 only for reviewed countries | Same conditions and reviewed facts | Stays off |

**Growth loop (the reference platform mig `1860`, `2350`, `2640`, kit `gsc-sync.ts`, `gsc-plan.ts`).** Search Console sync every 3 hours (per page, per page+query); "striking distance" = average position 5 to 30 with 100+ impressions, and "shown a lot, clicked little" = CTR under 1.0% with 100+ impressions. Those pages enter the rewrite queue (up to 5 a day, `seo-queue.mjs` / `seo-import.mjs` flow of `docs/seo-batches.md`): the copy is rewritten from the page's facts and the data block is deepened (more local data, a better FAQ), never padded. Pages not indexed after 30 days are re-sent on a growing schedule (50 URL inspections a day). Coverage is counted by bucket (indexed, crawled not indexed, discovered, unknown) for the priority set and the long tail apart (mig `1103`). A family is expanded only by the stage table above; a family whose indexed share stays under 20% for 8 weeks has its lowest-scoring half set to noindex while its data is improved.

## 4. the reference platform files to copy (read-only repo; paths use the inventory short forms)

| Piece | the reference platform files and migrations | What to change for PiggyBank |
|---|---|---|
| Terms and synonyms | mig `0095` (`place_terms`), `0098` (term rows), `0115` (coverage, synonyms), `2402` section D (`canonical_slug`, group triggers), `f/places/synonyms.ts` | Rename `place_terms` to `seo_terms`; vertical values become this business's families; seed the term and synonym rows listed in section 1. |
| Page route | `web/src/app/car-rental/[slug]/[place]`, `web/src/app/car-rental/[slug]/page.tsx`, `f/places/{route,HubPage,ServicePage,PlaceLeadForm,data,copy}.tsx?` | One route per family prefix; `HubPage` sections become this business's blocks; lead form posts to this business's `submit_place_lead` kinds. |
| Page read | mig `0095` `public.place_hub`, `2402` (wrapped version with synonyms and market mask) | `public.seo_page(family, term, place)`: one JSON row with facts, score, links; refuses off-region places. |
| Writing kit | `f/kit/{engine,facts,pages,plans,KitText,index}.ts`, `f/kit/lib/*.ts`, `f/kit/kit.test.ts` | Engine as is. Rewrite every bank in `lib/` for this business (no car words); keep the 10,000-address test with the same thresholds. |
| Depth sections | `f/seo/{depth,depth-data,local-data,facts,business,business-data}.ts`, `Depth.tsx`, mig `1100` | Sections become this business's data blocks (section 3 table); `local-data.ts` holds only vetted facts per city. |
| SEO data loads | `web/scripts/{seo-data,seo-import}.mjs`, `wf/seo-data.yml`, mig `0149`, `2001` | Feeds become this business's sources; runs as a server job (hub spec D9: no scheduled GitHub workflows). |
| Copy checks | `f/seo/{copy,copy-lint}.ts`, `scripts/check-seo-copy.mjs`, `web/tests/lint/{seo-audit,linkcheck}.mjs` | Kit `copy-lint.ts` and `audit.ts` first; add this business's banned words and the honesty rules of section 1. |
| Sitemaps | `web/src/app/sitemap*.xml/route.ts`, `app/sitemap-files/{index,priority,places}/[file]/route.ts`, `f/seo/sitemap.ts`, mig `0107`, `0109`, `0110`, `0115`, `0119`, `0124`, `0128` | Use kit `seo/sitemap.ts` (`urlset`, `sitemapIndex`, `chunk`); file families renamed per section 2; gated URLs only. |
| IndexNow | `web/src/server/seo-job.ts`, `f/seo/sweep.test.ts`, mig `0097` (`indexnow_*`), `0124`, `0220`, `1101`, `1103` | As is; daily ceiling default 10,000 for a new domain; sweep reads gated sitemap rows only. |
| Search Console and growth loop | `f/seo/{gsc-sync,gsc-plan,coverage,actions-model}.ts`, `ActionsView.tsx`, `SeoAdmin.tsx`, `GscCard.tsx`, `web/scripts/{gsc,gsc-coverage,seo-queue}.mjs`, mig `0564`, `1103`, `1860`, `2350`, `2640` | Kit already has `gsc-google`, `gsc-sync`, `gsc-plan`, `coverage` (use them); port the SQL of `1860`/`2350`/`2640` and the Admin page. |
| Cache and cost guards | `l/edge/{page-cache,global-store,crawl-scope,bot-shield,scraper-guard}.ts`, `web/custom-worker.ts`, mig `0533`, `0534`, `1860` | Translate to the Node entry middleware + Caddy + one Cloudflare Cache Rule (section 2 table); keep the path regex, TTLs, stale rules and the 70% guard. |
| Reviews on pages | mig `2002_r36s_reviews_everywhere`, `web/src/components/Reviews.tsx`, `f/seo/{reviews-ld.ts,SiteReviews.tsx}` | Kit `reviews-ld.ts`; reviews filtered to this place or region when there are enough. |
| Alternatives and comparisons | mig `0522_seo_alternatives`, `1102_r35m_01_motors_terms`, `2003_r36s_page_families` | Same wording rule: the other company is named only as what was searched, with the not-affiliated sentence, and nothing is said about it; our own figures only. |
| Scope and market switches | mig `2350_r37_seo_market`, `2402_r40_seo_scope`, `2403` | Set switches instead of regions (chains, coins, countries or roles on and off), per-family index switches, `search_scope`. |
| World places (vendored) | the platform kit release `@almash/kit/places` world tier | Vendored into `src/kit/places` per the standalone rule; countries and cities15000 only |

Migrations are renumbered into this repo's `db/migrations/` and never edited after they are applied. Every reference platform noun (car, vehicle, rental, renter, fleet, delivery reach) is renamed; the copy check fails on the reference platform words in PiggyBank source.

## 5. Releases and acceptance

| Release | SEO pages work |
|---|---|
| R1 | PB1, PB6, PB8 on the marketing site, sitemaps, IndexNow, cache, Search Console (the plan's R1 SEO rows) |
| R2 | PB2 merchant pages once cardholder transactions exist (cardholder portal) |
| R5 | PB5, then PB3, PB4, PB7 for reviewed countries only |

Acceptance for the first family (live site; each is a test or a command):

- [ ] `/spend/usdt/trc20` answers 200 with the issuer's minimum top-up, fees and limits and the live network fee with its date, at least 8 page-specific facts, Breadcrumb + FAQPage JSON-LD; the copy check refuses "legal in", "no ID required" and "guaranteed".
- [ ] A merchant with 2 successful payments in 90 days is `noindex`; with 3 it is indexable and in the sitemap (DB test).
- [ ] The second request for the same page shows `cf-cache-status: HIT` and the origin log shows no render; a burst of 300 distinct uncached pages a minute with a crawler user agent keeps the container under its `cpus` cap, gets 503 with Retry-After once the render queue is full, and a person's request in the same minute gets 200.
- [ ] A page below the gate answers 200 with `noindex, follow`, is absent from every sitemap file and the IndexNow queue, and no indexed page links to it (DB test plus linkcheck).
- [ ] A synonym URL answers 301 to its group page in one hop; the group page shows "Also searched as: ..."; a place (or chain, coin, country, role) in a switched-off set answers 404 with no database call in the log.
- [ ] Every sitemap file holds at most 50,000 URLs (place files 25,000); `/sitemap-priority-1.xml` is first in the index; 500 sampled sitemap URLs all answer 200, indexable and self-canonical (linkcheck).
- [ ] `kit.test.ts` over 10,000 sampled addresses: no unfilled slot, word counts in range, Flesch 50 or more, near-duplicates (similarity 0.5 or more) under 1%.
- [ ] A changed page is in the IndexNow queue within one tick; a mocked 429 pauses the queue until Retry-After.
- [ ] Search Console connected, sitemap index submitted, the 3-hourly sync fills the striking-distance list (shown empty with a plain reason until data exists).

Expansions are not new code: each later family is a term set, a route prefix and its data block, switched on by Program settings once its stage condition (section 3) holds.
