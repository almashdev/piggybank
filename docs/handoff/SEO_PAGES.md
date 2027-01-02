# PiggyBank SEO pages (as built, Jan 2 2027)

Crypto card (piggybank.cards), standalone build. Online product: the place is the country, region, city or neighbourhood of the reader. Every page that answers is offered to search (REQ-155); no gate holds a page back. Address grammar and sitemaps: `docs/seo-grid.md`. Searches and gaps: `docs/seo/keywords.md`.

## 1. Multipliers

| Multiplier | Count | Where |
|---|---|---|
| Coins in the kit list (coin grid) | 10,733 | `src/lib/seo-grid/crypto.ts` |
| Pages per coin: hub, 28 reasons, 4 features per reason | 141 | same |
| Places with pages | 3,250 | `src/lib/seo-grid/places.ts` |
| Coins and coin-network pairs in the top-up catalogue | 10 and 23 | `db/migrations/0005_seo.sql`; all off until an Admin switches them on |
| Kinds of spending | 20 | `src/lib/seo-grid/dims.ts` |
| Uses | 5 | same |
| Variants of a spend page (kind x use) | 126 | `src/lib/seo-grid/grid.ts` |
| Variants of a comparison page (use) | 6 | same |

## 2. Page families and counts

Spend and comparison counts are with all 10 coins and 23 pairs switched on. A fresh database has none on.

| Family | Address | No place | In places (x 3,250) |
|---|---|---|---|
| Coin grid | `/crypto/<coin>[/<reason>[/<feature>]][/in/<place>]` | 1,513,353 | 4,918,397,250 |
| Spend a coin, coin on a network | `/spend/<coin>[/<network>][/at/<kind>][/for/<use>][/in/<place>]` | 4,158 | 13,513,500 |
| Coin and network comparisons | `/compare/coins/...`, `/compare/networks/...` | 504 | 1,638,000 |
| Card comparisons and alternatives | `/compare/<card>-vs-piggybank`, `/alternatives/<card>` | 12 for each listed card | 39,000 for each listed card |
| Top up from a wallet | `/top-up/<coin>/<network>/from/<wallet>` | 23 for each listed wallet | none |
| Place hubs | `/in/<place>` | | 3,250 |
| Hubs | `/spend`, `/crypto`, `/crypto-list/<letter>`, `/in`, `/compare`, `/guides` | one each, one per letter | |
| Answers and price | `/faq`, `/fees`, `/guides/<slug>`, `/guide` | fixed and guide pages | |
| Card kinds and offers | `/non-kyc-crypto-card`, `/virtual-crypto-card`, `/crypto-debit-card`, `/physical-card`, `/tiers`, `/vault`, `/refer`, `/concierge`, `/licensing` | 9 | |
| Reviews | `/reviews` | in search once a real review exists | |

## 3. Sections of each family, against the reference vehicle page template

The template is: address multipliers, a unique title, description and heading, the item's own figures with sources, figures for the place, questions, links to siblings and the full offer.

| Family | Figures | Questions | Links | Offer list |
|---|---|---|---|---|
| Coin grid | token list facts, open top-up routes (smallest, time, confirmations), fee and calculator on the hub, text for the reason, feature and place | yes | reasons, features, spend page, nearby places, the place hub | yes |
| Spend, top-up | open routes, sourced facts, steps, what to know | yes | networks, kinds, uses, nearby places, place hub, related | yes |
| Coin and network comparisons | open routes, sourced facts side by side, what to weigh | yes | both sides, uses, nearby places, place hub | yes |
| Card comparisons, alternatives | own sourced facts, not-affiliated sentence | yes, from facts | uses, nearby places, related | yes |
| Place hubs | fee, card post to that country and its price | none | every spend and comparison page there, the main coins there, places inside and near | yes |
| Card kinds and offers | prices, limits and tiers from settings | yes | each other, fees, terms | yes |
| Answers and price, guides | figures filled from settings | where the page has them | guides, fees | yes |

The offer list is `offerItems` in `src/features/site/key-pages.ts`, drawn by `src/components/site.tsx` and in the app by `src/server/mobile-public-pages.ts`.

Every page: one `<h1>`, canonical on its own origin, Organization, WebSite and Breadcrumb JSON-LD, FAQPage where it has questions, sitemap by family (`src/lib/seo-grid/parts.ts` and `pages.xml`).

## 4. Held back, and why

| Not built | Why |
|---|---|
| Merchant pages (`/pay/...`) and travel city pages | need real cardholder payments as evidence; a card page never says a shop accepts it without that |
| Country pages with issuer rules, cash machine figures | need issuer-approved, sourced text |
| Review and rating markup | needs real reviews |
| French | owner decision; the issuer agreement covers the English listing |
| Search volumes and growth work by query | needs Search Console connected (owner) |

State, Jan 2 2027: the pages above are in pull request 142. They are live only after the next release.
