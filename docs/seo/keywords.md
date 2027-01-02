# PiggyBank keyword report and offer check (Dec 25, 2026; offer check and gaps updated Jan 2, 2027)

## 0. Which page answers which search

One page per group. A new page needs a row here first, so that two pages never compete for one search. "Waits for facts" = the page is live and offered to search, and shows more once an Admin enters its sourced facts. Admin, SEO and facts, lists what is missing and links to the form; one To-do points there until the list is empty.

| Keyword group | What the person wants | Page | State |
|---|---|---|---|
| non-KYC crypto card, no KYC crypto card | a card without an ID upload, and what is asked instead | `/non-kyc-crypto-card` | live |
| crypto card, Telegram crypto card | a card | `/` | live |
| virtual crypto card | a card number today | `/virtual-crypto-card` | live |
| crypto debit card | pay in shops from a crypto balance | `/crypto-debit-card` | live |
| physical crypto card, metal crypto card, virtual vs physical | a card in the hand | `/physical-card`, `/vault` | live |
| crypto card fees, top-up fee, ATM fee and limit | the price | `/fees` | waits for facts beyond the settings (ATM) |
| crypto card rewards, points | what a payment earns | `/tiers` | live |
| crypto card referral | earn from friends | `/refer` | live |
| crypto concierge, discount paid in crypto | cheaper bookings | `/concierge` | live; says requests are closed while the concierge is off |
| white label crypto concierge, licensing | run it under an own brand | `/licensing` | live |
| spend [coin], [coin] on [network] card, top up from [wallet] | top up with one coin | `/spend/<coin>`, `/spend/<coin>/<network>`, `/top-up/...` | waits for facts |
| [coin] card, crypto card for subscriptions, online shopping | use one coin for one purpose | `/crypto/<coin>`, `/crypto/<coin>/<reason>` | live |
| [card] alternative, [card] vs PiggyBank | choose between two cards | `/alternatives/<card>`, `/compare/<card>-vs-piggybank` | waits: an Admin lists the card |
| [network] vs [network], [coin] vs [coin] | the cheaper way to send | `/compare/networks/...`, `/compare/coins/...` | live for accepted coins |
| crypto card in [country] | does it work where I live | `/in/<country>` | live |
| which crypto card in Telegram, cost of spending crypto, pay with USDT in a shop, paying abroad, hotels and petrol, what if a card closes | the answer to one question | `/answers`, `/answers/<question>` | live |
| which network, sent on the wrong network, card declined | an answer | `/guides/<slug>`, `/faq` | live |
| is my balance safe, what happens after a flagged top-up | trust | `/transparency`, `/freeze-policy`, `/status` | live |
| Apple Pay, Google Pay crypto card | phone wallets | `/virtual-crypto-card`, `/faq` (both say "Not yet") | live; no page of its own until the issuer supports it |

Read from the code on origin/main and from web search. The site is not live on our server, so nothing here was checked on a live page.

**No search volumes.** Search Console is not connected. Volumes, clicks and positions come once it is. The order below is a judgement from search result pages, not from data.

State: **has** = a page targets it. **weak** = a page touches it, or the page is empty or noindex on a fresh database. **missing** = no page.
"Who ranks" = a result seen on Dec 25 in a US web search. It is a sample, not a rank check. Card issuers' own blogs also rank; they are not linked here.

Rule for every fix below: no promise of anonymity from the law, no investment advice, and only facts the card issuer has confirmed.

## 1. Head terms

| Keyword | Intent | Our page | State | Who ranks now |
|---|---|---|---|---|
| non-KYC crypto card, no KYC crypto card | find a card | `/non-kyc-crypto-card` | has | [ranked list](https://cryptoslate.com/crypto-cards/no-kyc-cards/), [list](https://coingape.com/crypto-cards/no-kyc/) |
| crypto card | find a card | `/` | has | [list hub](https://cryptoslate.com/crypto-cards/) |
| crypto debit card | find a card | `/crypto-debit-card` | has | [list](https://cryptoslate.com/crypto-cards/debit/) |
| virtual crypto card | find a card | `/virtual-crypto-card` | has | [list](https://cryptoslate.com/crypto-cards/virtual/) |
| Telegram crypto card | find a card | `/`, `/how-it-works` | has | [directory page](https://cardik.duckdns.org/en/telegram-crypto-card-bots/) |
| crypto card with Apple Pay or Google Pay | feature | `/virtual-crypto-card`, `/faq` | has: both say "Not yet" | [list](https://cryptoslate.com/crypto-cards/apple-pay-google-pay/) |

## 2. Cost and fee questions

| Keyword | Intent | Our page | State | Who ranks now |
|---|---|---|---|---|
| crypto card fees | price | `/fees` | has: fee, every price and the limits from settings (`src/app/(site)/fees/page.tsx`) | [list](https://cryptoslate.com/crypto-cards/low-fee/), [explainer](https://azbigmedia.com/business/how-crypto-debit-cards-charge-you-fx-fees-spreads-and-top-up-costs-explained/) |
| crypto card top-up fee | price | `/fees`, `/transparency` | weak | [explainer](https://financefeeds.com/crypto-card-top-up-fees-explained/) |
| crypto card ATM fee and limit | price | `/spend/<coin>/<network>/for/atm` | weak (no figure) | [explainer](https://financefeeds.com/crypto-card-top-up-fees-explained/) |
| crypto card rewards, metal crypto card | compare perks | `/tiers`, `/vault` | has | [list](https://cryptoslate.com/crypto-cards/rewards-card/), [list](https://coingape.com/crypto-cards/cashback-rewards/) |

## 3. Comparison terms

| Keyword | Intent | Our page | State | Who ranks now |
|---|---|---|---|---|
| [card name] alternative | switch | `/alternatives/<card>` | weak (no card is listed until an Admin adds one) | [directory](https://alternativeto.net/software/cryptocardhub/about) |
| [card name] vs PiggyBank | choose | `/compare/<card>-vs-piggybank` | weak (same) | [compare tool](https://coingape.com/crypto-cards/compare/) |
| best crypto cards 2026 | shortlist | none (a list to be on) | missing | [compare tool](https://defillama.com/crypto-cards), [directory](https://www.spendnode.io/crypto-cards/directory/) |
| virtual vs physical crypto card | choose | `/physical-card` | has | a section inside [this list](https://cryptoslate.com/crypto-cards/no-kyc-cards/) |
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
| crypto card in [country] | `/in/<country>` | has: fee, card post to that country, every coin, network and comparison page there (`src/features/seo/facts.ts`) | [list](https://cryptoslate.com/crypto-cards/apple-pay-google-pay/) covers regions |
| crypto concierge, travel discount paid in crypto | `/concierge` | has | [news](https://www.phocuswire.com/cryptocurrency-rise-travel) |

## 5. Questions people ask, and where we answer

| Question | Where we answer |
|---|---|
| Is it legal to use a crypto card without KYC? | `/non-kyc-crypto-card`. Do not claim legality. Say what we ask for, and that the reader must follow local law (`/legal/terms` has that line) |
| Do true no-KYC crypto cards still exist? ([source](https://cryptoslate.com/crypto-cards/no-kyc-cards/)) | `/non-kyc-crypto-card` says what we ask |
| What makes a provider ask for ID later? (same source) | part: `/transparency`, "When we act on an account" (checks after a flagged deposit, chargeback abuse, an issuer request or a legal order) |
| What happens to the balance if a check happens? (same source) | `/transparency` |
| Can I get a physical card? (same source) | `/physical-card` |
| Can I withdraw at an ATM? (same source) | `/spend/.../for/atm` says the issuer decides; no figure yet |
| Can I get one in Europe? (same source) | `/in/<country>` says offered worldwide |
| What are the spending limits? | `/fees`, by tier |
| Can I use it for online shopping and subscriptions? | `/crypto/<coin>/shop-online`, `/crypto/<coin>/pay-for-subscriptions` |
| Which coins and networks can I top up with? | `/faq`, `/spend` |

## 6. Every gap, built or not (checked against the code, Jan 2 2027)

| Gap | State |
|---|---|
| Offer list on the pages for one kind of card, tiers, vault, referral, concierge, licensing | built: `src/features/site/key-pages.ts` (`OFFER_FAMILIES`, `offerItems`) |
| Top-up by coin and the metal card missing from the offer list | built: same file |
| Smallest top-up, usual time and confirmations on coin, network, top-up, comparison and "find your coin" pages | built: `src/features/seo/facts.ts` (`routesSection`) |
| Country and place pages linking comparisons and coin pages for that place | built: `src/features/seo/facts.ts` (`placeSections`) |
| Questions markup on coin and network comparisons | built: `src/features/seo/CompareCoins.tsx` |
| Apple Pay, Google Pay | answered "Not yet"; waits for the issuer |
| Cash machine fee and limit | not built: waits for a sourced fact from the issuer |
| Issuer fees and limits as facts on coin, network and comparison pages | not built: an Admin enters them (Admin, SEO and facts, "Facts still missing") |
| Comparisons with a named card | not built: an Admin lists the card |
| Top-up from a named wallet | not built: an Admin lists the wallet |
| Review page in search | waits for real reviews |
| French | waits for an owner decision |
| Search volumes, clicks, positions | waits for Search Console (owner connects) |
| Listing on "best crypto cards" directories | outside the site, see section 7 |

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

Where a visitor meets them: the menu and the footer link every offer, and the "What you get" bar (`src/features/site/OfferBar.tsx`) shows the whole list under every search page family. A test holds it there (`src/features/site/key-pages.test.ts`). Concierge and licensing leave the bar while the concierge is switched off; their pages stay offered to search.

| Offer | Page |
|---|---|
| Top up with crypto | `/spend` |
| Virtual card | `/virtual-crypto-card` |
| Physical and metal card | `/physical-card`, `/vault` |
| Tiers and points | `/tiers` |
| Referral | `/refer` |
| Concierge | `/concierge` |
| Licensing | `/licensing` |
