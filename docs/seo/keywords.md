# PiggyBank keyword report and offer check (Dec 25, 2026)

Read from the code on origin/main and from web search. The site is not live on our server, so nothing here was checked on a live page.

**No search volumes.** Search Console is not connected. Volumes, clicks and positions come once it is. The order below is a judgement from search result pages, not from data.

State: **has** = a page targets it. **weak** = a page touches it, or the page is empty or noindex on a fresh database. **missing** = no page.
"Who ranks" = a result seen on Dec 25 in a US web search. It is a sample, not a rank check. Card issuers' own blogs also rank; they are not linked here.

Rule for every fix below: no promise of anonymity from the law, no investment advice, and only facts the card issuer has confirmed.

## 1. Head terms

| Keyword | Intent | Our page | State | Who ranks now |
|---|---|---|---|---|
| non-KYC crypto card, no KYC crypto card | find a card | none | missing | [ranked list](https://cryptoslate.com/crypto-cards/no-kyc-cards/), [list](https://coingape.com/crypto-cards/no-kyc/) |
| crypto card | find a card | `/` | has | [list hub](https://cryptoslate.com/crypto-cards/) |
| crypto debit card | find a card | `/` | weak (words not in the title) | [list](https://cryptoslate.com/crypto-cards/debit/) |
| virtual crypto card | find a card | none | missing | [list](https://cryptoslate.com/crypto-cards/virtual/) |
| Telegram crypto card | find a card | `/`, `/how-it-works` | has | [directory page](https://cardik.duckdns.org/en/telegram-crypto-card-bots/) |
| crypto card with Apple Pay or Google Pay | feature | none | missing (support not stated anywhere) | [list](https://cryptoslate.com/crypto-cards/apple-pay-google-pay/) |

## 2. Cost and fee questions

| Keyword | Intent | Our page | State | Who ranks now |
|---|---|---|---|---|
| crypto card fees | price | `/fees` | weak (empty until facts are entered) | [list](https://cryptoslate.com/crypto-cards/low-fee/), [explainer](https://azbigmedia.com/business/how-crypto-debit-cards-charge-you-fx-fees-spreads-and-top-up-costs-explained/) |
| crypto card top-up fee | price | `/fees`, `/transparency` | weak | [explainer](https://financefeeds.com/crypto-card-top-up-fees-explained/) |
| crypto card ATM fee and limit | price | `/spend/<coin>/<network>/for/atm` | weak (no figure) | [explainer](https://financefeeds.com/crypto-card-top-up-fees-explained/) |
| crypto card rewards, metal crypto card | compare perks | `/transparency` (tier table only) | weak | [list](https://cryptoslate.com/crypto-cards/rewards-card/), [list](https://coingape.com/crypto-cards/cashback-rewards/) |

## 3. Comparison terms

| Keyword | Intent | Our page | State | Who ranks now |
|---|---|---|---|---|
| [card name] alternative | switch | `/alternatives/<card>` | weak (no card is listed until an Admin adds one) | [directory](https://alternativeto.net/software/cryptocardhub/about) |
| [card name] vs PiggyBank | choose | `/compare/<card>-vs-piggybank` | weak (same) | [compare tool](https://coingape.com/crypto-cards/compare/) |
| best crypto cards 2026 | shortlist | none (a list to be on) | missing | [compare tool](https://defillama.com/crypto-cards), [directory](https://www.spendnode.io/crypto-cards/directory/) |
| virtual vs physical crypto card | choose | none | missing | a section inside [this list](https://cryptoslate.com/crypto-cards/no-kyc-cards/) |
| USDT or USDC for card top-ups | choose | `/compare/coins/usdc-vs-usdt` | weak (off until coins are accepted) | not checked |

## 4. Per coin and per network

In the code: USDT, USDC, BTC, ETH, SOL, TRX, BNB, LTC, DAI, TON over TRC20, ERC20, BEP20, Solana, Base, Arbitrum, Polygon, Bitcoin, Litecoin, TON (`db/migrations/0005_seo.sql:40-52`). All start as not accepted.

| Keyword | Our page | State | Who ranks now |
|---|---|---|---|
| USDT TRC20 card, top up card with USDT | `/spend/usdt/trc20` | weak (off) | [guide](https://web3.bitget.com/en/academy/how-to-top-up-your-crypto-debit-card-with-usdt) |
| spend USDC on Solana with a card | `/spend/usdc/solana` | weak (off) | [list](https://cryptoslate.com/crypto-cards/virtual/) |
| spend bitcoin with a virtual card | `/spend/btc`, `/crypto/bitcoin` | weak | [list](https://coingecko.com/learn/top-crypto-cards) |
| top up from [wallet or exchange] | `/top-up/<coin>/<network>/from/<wallet>` | weak (no wallet listed) | not checked |
| crypto card for subscriptions, streaming, online shopping | `/crypto/<coin>/pay-for-subscriptions`, `/spend/.../for/subscriptions` | has for coin pages | [post](https://2themoon.substack.com/p/from-netflix-to-ryanair-what-a-crypto) |
| crypto card in [country] | `/in/<country>` | has (thin: links and counts) | [list](https://cryptoslate.com/crypto-cards/apple-pay-google-pay/) covers regions |
| crypto concierge, travel discount paid in crypto | none | missing (concierge is off by default) | [news](https://www.phocuswire.com/cryptocurrency-rise-travel) |

## 5. Questions people ask, and where we answer

| Question | Where we answer |
|---|---|
| Is it legal to use a crypto card without KYC? | missing. Do not claim legality. Say what we ask for, and that the reader must follow local law (`/legal/terms` has that line) |
| Do true no-KYC crypto cards still exist? ([source](https://cryptoslate.com/crypto-cards/no-kyc-cards/)) | missing |
| What makes a provider ask for ID later? (same source) | part: `/transparency`, "When we act on an account" (checks after a flagged deposit, chargeback abuse, an issuer request or a legal order) |
| What happens to the balance if a check happens? (same source) | `/transparency` |
| Can I get a physical card? (same source) | missing on public pages (only `/transparency` replacement price and `/legal/cancellation`) |
| Can I withdraw at an ATM? (same source) | `/spend/.../for/atm` says the issuer decides; no figure yet |
| Can I get one in Europe? (same source) | `/in/<country>` says offered worldwide |
| What are the spending limits? | `/fees` once facts are entered |
| Can I use it for online shopping and subscriptions? | `/crypto/<coin>/shop-online`, `/crypto/<coin>/pay-for-subscriptions` |
| Which coins and networks can I top up with? | `/faq`, `/spend` |

## 6. Gaps, most important first

1. **The main search, "non-KYC crypto card", has no page, and no public page answers what ID is asked.** The FAQ is silent (`src/features/site/content.ts:13-21`). The privacy text says the website asks for no identity documents (`content.ts:27`), which is about the website, not the card. Write one plain page from issuer-confirmed facts: what we ask, when more checks happen, what happens to the balance. The copy checks block "no kyc" and "anonymous" (`src/features/seo/page.ts:107`, `tests/lint/copylint.mjs:11`). Keep that.
2. **Money pages start empty.** Coins, pairs, wallets and compare cards are off (`db/migrations/0005_seo.sql:7-14`), and a page needs 8 sourced facts to be indexed (`0005_seo.sql:33`, `:88`). So `/fees`, `/spend`, `/compare` have little or nothing until an Admin enters the issuer's facts.
3. **The coin pages have no way in.** `/crypto` is in the sitemap but not in the menu or footer (`src/components/site.tsx:54-55`, `src/components/menu.ts:4-13`).
4. **Offers the card has are not sold on any page:** tiers, points, metal and physical card, referral, concierge, licensing (see section 8). Add a `/rewards` or `/card` page and put it in `components/site.tsx:54`.
5. **"Virtual card" and "debit card" are not used** in titles, though the tiers give virtual cards (`db/migrations/0026_card_core.sql:103-113`). See `src/app/(site)/page.tsx:7`. Use only if the issuer agreement allows the wording.
6. **Apple Pay, Google Pay and ATM support are not stated.** Get the answer from the issuer, then add a sourced fact. Do not write it before.

## 7. Places to be listed (free and honest only, no paid links)

- [SpendNode](https://www.spendnode.io/get-listed/): has a free listing (logo, name, link), reviewed, not automatic. Skip the paid tiers.
- [DefiLlama crypto cards](https://defillama.com/crypto-cards): check how a card is added.
- [AlternativeTo](https://alternativeto.net/software/cryptocardhub/about): a user-listed software directory; check its rules.
- [CryptoSlate](https://cryptoslate.com/crypto-cards/) ranks cards and shows an affiliate note; it describes no submit route on the page read. Contact them only for an unpaid correction or inclusion.

## 8. Offer check

Offers in the code:
- Card, topped up with crypto, run from the Telegram bot (`src/features/site/content.ts:14-16`)
- Coins and networks for top-up (`db/migrations/0005_seo.sql:40-52`)
- Three tiers with virtual cards, points, and a numbered metal card (`db/migrations/0026_card_core.sql:103-113`)
- Physical card (`content.ts:45`, `src/app/(site)/transparency/page.tsx:28`)
- Referral payouts and partner links (`0026_card_core.sql:103`, `db/migrations/0011_concierge_money.sql:78`)
- Concierge discounts, off by default (`db/migrations/0008_concierge.sql:52`)
- Licensing the concierge to businesses (`src/content/deck.ts:28-32`)

The header menu and footer are shared by the public pages through `Shell` (`src/components/site.tsx:37-64`). They link how it works, fees, coins, compare and countries, and the Telegram button. They link none of tiers, points, physical card, referral, concierge or licensing (`site.tsx:54-55`).

| Page family | Card and Telegram | Coins | Tiers, points, physical | Referral, concierge, licensing |
|---|---|---|---|---|
| `/`, `/how-it-works`, `/about`, `/faq`, `/guide` | yes | footer link | no | no |
| `/fees` | yes | footer link | only if entered as facts | no |
| `/transparency` | yes | footer link | tiers, points, replacement price (`transparency/page.tsx:27-29`) | no |
| `/reviews` | yes | footer link | no | concierge named (`reviews/page.tsx:13`) |
| `/spend...`, `/top-up...` | yes | footer link | no | no |
| `/compare...`, `/alternatives...` | yes | footer link | no | no |
| `/crypto`, `/crypto/<coin>...`, `/crypto-list/<letter>` | yes | footer link | no | no |
| `/in`, `/in/<place>` | yes | yes, `in/[place]/page.tsx` coin links once coins are on | no | no |

**Result: no page family shows every offer.** `/transparency` comes closest. Before advertising a switched-off offer (concierge, licensing), switch it on and check the issuer agreement allows the words. One offer list in `src/components/site.tsx:52-57`, driven by those switches, would cover every family at once.
