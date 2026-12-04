# PiggyBank card platform: competitor research and product spec

Status: spec v1, 2026-11-20; owner decisions answered the same day (section 8). Built in R5 (`docs/releases/r5-card.md`).
Scope: piggybank.cards web app, the Telegram bot (@piggybankcardsbot) plus a Telegram Mini App, the Admin portal, and the issuer adapter.
Build home: PiggyBank's own server, codebase and accounts. Nothing is shared with other Almash builds, and the hub talks to it only through the API.

How to read this:
- P0 = needed to launch with trust.
- P1 = within the first 60 days after launch.
- P2 = roadmap.
- Every number marked "default" is editable in Admin > Settings, is versioned, and writes to the audit log.

---

## 1. Competitor matrix

The data comes from issuer help pages, review sites and news (see Sources). It is as of Nov 2026 unless noted. Terms change often, so the "paid in" and "caps" columns matter more than the headline %.

| Card | Model / custody | KYC | Tiers and how you qualify | Rewards: rate / cap / paid in | Redemption | Key fees and limits | Controls and wallets | Trust signals | What reviews say |
|---|---|---|---|---|---|---|---|---|---|
| **Crypto.com Visa** | Custodial prepaid (fiat pre-loaded) | Full | Basic free; Plus $4.99/mo or $500 CRO stake (12-mo lock); Pro $29.99/mo or $5k CRO; Private $50k CRO; Obsidian $500k; Prime $1M invite (renamed Jan 2026) | 0 / 2% (cap $25/mo) / 3% (cap $75/mo) / 4% / 5% / 8% uncapped; **paid in CRO** about 24h after spend; drops to 0 if the stake or subscription lapses | Held in CRO in the app; Spotify/Netflix rebates; travel up to 20 to 30% | 0% FX advertised; $200/mo free ATM on Basic | Instant virtual card, Apple/Google Pay | Visa principal member, Visa Zero Liability, published PoR, $750M insurance claim; 2022 hack of $34M (reimbursed) | Caps, 12-mo lockups, token-price risk, complexity |
| **Coinbase Card** (prepaid Visa, US) | Custodial | Full | None (Coinbase One Amex is a separate credit card) | Variable, "up to 4%" in rotating crypto; you pick the asset; credited at once | Crypto in your account | $0 annual/FX/ATM; 0.5 to 2% spread on non-USDC; $2,500/day POS, $25k max balance, $5k loads/24h | Instant freeze, push on every transaction, built-in MCC blocks, Apple/Google Pay | USD at Pathward (FDIC up to $250k), public company | Pre-auth merchants (gas, hotels, car rental) decline; refunds come back as USD; rewards clawed back on returns |
| **Gemini Credit Card** (Mastercard, US) | Credit card, rewards custodial | Full + credit check (670+) | None; you pick a SOL edition or a metal design | 4% gas/EV/transit/rideshare (cap $300 spend/mo), 3% dining, 2% groceries, 1% other; up to 10% at partners; **paid in 50+ crypto** when the transaction posts | Crypto in the Gemini account; SOL auto-staked | $0 annual, 0% FX; APR 18.49 to 34.49% | Freeze, alerts, spending limits, Apple/Google/Samsung Pay | SOC 2 Type 2, NYDFS, cold storage | Category coding depends on merchant MCC; welcome bonus removed Jan 2026 |
| **Nexo Dual Card** (EEA/UK) | Custodial; **credit mode** borrows against crypto (up to 50% LTV) or debit mode | Full | Base / Silver 1% / Gold 5% / Platinum 10% of portfolio held in NEXO; no lock | Credit mode only: 0.5 to 2% in NEXO or 0.1 to 0.5% in BTC; needs a $5k+ balance; APR 13.9% to 1.9% by tier | Held in the account | FX 0.2/0.7% (weekday/weekend) in EEA, 2/2.5% elsewhere; $20k/mo; physical cards paused since Jan 2025 | Freeze, push on every transaction, **3DS via push approval**, asset priority order | Insurance via BitGo/Ledger Vault, SOC 2 | Margin calls, NEXO-token concentration |
| **Bybit Card** (EEA/AU/others) | Custodial | Full | VIP 0 to 5 + Supreme (VIP1 = $100k balance or high trading volume) | Points: 0.2% (VIP0) to 10% (Supreme); monthly point caps 5k to 300k; 500 pts = 1 EUR/USD; points pending 3 days, never expire | Trading bonuses, fee coupons, merch, NFTs (mostly inside Bybit) | FX 0.5 to 1%, conversion 0.9%, ATM 2% after 100/mo; limits can't be adjusted | Freeze, view details, PIN reset, replace, biometrics, choose up to 5 spend assets; EMV 3DS; Apple Pay limited | Exchange PoR | **Cards permanently blocked "for compliance reasons" with funds frozen for weeks, template replies, points lost** (Reddit, via Coinspeaker) |
| **Binance Mastercard** (BR/AU/NZ/PE, region-gated) | Custodial | Full | No tiers (old BNB tiers retired) | Up to 2 to 3% by region, **paid in BNB**, region caps | BNB in the wallet | Conversion 0.9% (0.1% USDC), FX 2%, $20k/day and $20k/mo | Freeze, push on every transaction, biometrics, Apple/Google Pay | Periodic PoR, SAFU fund (self-funded) | Unstable country list; governance concerns (2023 DOJ settlement) |
| **OKX Card** (EEA, Jan 2026) | **Self-custody smart wallet**; stablecoins stay in the wallet until checkout | Full | Regular / VIP | Promo up to 15% / 20% in crypto for 30 days, credited instantly | Crypto | No transaction or FX fees; 0.4% stablecoin-to-EUR spread | Apple/Google Pay | Licensed EU partner, Mastercard | Too new to judge |
| **Bitget Wallet Card** | Custodial (Immersve EU, DCS Asia) | Full | None | No ongoing rewards; up to $20 welcome; promos | n/a | 0 fee inside a $400/mo quota, then 1.7% FX; USDC/USDT only; $12k/day | Freeze, push alerts, Apple/Google Pay, WeChat/Alipay | No PoR disclosed | Pre-auth declines |
| **RedotPay** | Custodial prepaid; HK-based | Full (2-min ID + selfie); **US blocked** | Virtual $10, Physical $100; Pro $12.90/mo | Base: none; Pro: 3% on Apple/Google Pay (cap $600/mo) | Card balance | **1% conversion on every spend + 1.2% FX = 2.2% abroad**; ATM 2 to 3% | Per-purchase and daily limits; online/offline/ATM toggles; currency priority; auto-freeze after wrong PIN/CVV; statement export; low-balance alerts | Licences: HK, LT VASP, Canada MSB, FinCEN MSB; **no PoR** | **Support closes chats and doesn't answer emails; deposits "under review" for weeks; disputes asking for upfront fees (700 USDT); unexplained deductions** (Trustpilot) |
| **KAST** | Custodial; issuer Third National | Full (Sumsub) | Standard free; Premium $1,000/yr (metal X Card); Private $10,000/yr (24k gold) | 1.5% (first $2k/mo) / 2% (first $10k) / 3% (first $50k), **paid in USD to a rewards balance**; + KAST points (to non-tradable "KPU" units in Dec) | **14-day timelock, manual Redeem, next purchase only, not withdrawable**; clawback on refunds | 0% stablecoin top-up; 2 to 5% non-stable conversion; FX 0.5 to 1.75%; **$0.50 decline fee**; ATM $3 + 2% | Apple/Google Pay; up to 10 cards | Visa disputes | 59% one-star on Trustpilot: **accounts blocked without a reason, KYC review takes days while the app says "1 minute", contradictory agents, chargebacks refused, account closed mid-dispute** |
| **ether.fi Cash** (Visa, credit) | **Non-custodial vault** (Turnkey TEE); Direct Pay or **Borrow mode** against collateral | Unverified borrow ≤ $10k; verified ≤ $1M | Core free; Luxe $15k Liquid / 30k ETHFI staked / 5k pts/mo / $199/yr; Pinnacle $100k / 150k / 25k / $999/yr; VIP $500k invite | 3% then 1% then 0.5% by monthly spend band (Core first $2k, Luxe $10k, Pinnacle $50k); VIP 4%; **paid in ETHFI** at clear-time price | **7-day lock, then claim**; reversed on refunds; MCC exclusions | FX +0.5% / +0.25% / 0%; ATM $25k/24h, 10 free/mo on Core | Apple/Google Pay | Self-custody, on-chain; no FDIC | Rates change often; token payout |
| **Gnosis Pay** | Self-custody Safe on Gnosis Chain | Full | Hold 0.1 / 1 / 10 / 100 GNO, +1% for OG NFT | 1 to 4% (5% max), weekly caps $250 to $1,250, **paid weekly in GNO on-chain** | On-chain | 0% FX/conversion/gas | Apple/Google Pay | Self-custody | **Exploit Jun 2026 (~$1.5M, absorbed); consumer cards closing 20 Dec 2026; data breach Nov 2026 (names, addresses, card numbers, wallets) leading to forced 3DS** |
| **MetaMask Card** (Mastercard, issuer Cross River) | Self-custody: spends from the wallet at the point of sale | Full | Virtual free; Metal $199/yr | 1% uncapped / Metal 3% on first $10k/yr then 1%; rewards points stored off-chain | Not clearly published | Virtual 1% cross-border, Metal 0%; $15k/$30k per day | Biometric signing, Apple/Google Pay | Self-custody | Points not on-chain; coverage stated inconsistently |
| **Plutus** (UK/EU) | Fiat e-money at Modulr | Full | Subscription £6.99 / £9.99 / £19.99 with spend caps £250 / £500 / £1,000; PLU staking ranks 3 to 9% | **Paid in PLU** about the 5th of the next month to a self-custody wallet; £10 "perks" (Netflix, Spotify, Tesco…) | PLU; perks rotate monthly | FX and ATM 2.5% | Freeze, real-time push, **monthly rotating virtual numbers**, 3DS2 above £30 | Modulr safeguarding | App Store 2.1/5; transparency is weak |
| **Wirex** | Self-custody spend (Privy keys); fiat at an EMI | Full | Base free / Premium ($500 + 1% WPAY) / Elite ($2.5k + 3% WPAY, or $50k) / Metal; **recalculated daily, 24h downgrade grace** | 1% / 3% (up to 8% on Metal), **paid in USD**; redemption caps $100 / $300 per month roll forward; 50% subscription rebates (Uber One, ChatGPT) | USD | 0% FX markup | **Passkey login**, freeze, per-transaction alerts, Apple/Google Pay | EMI safeguarding | App Store 1.9/5 (small sample) |
| **SolCard** | Custodial prepaid Mastercard | **No-KYC virtual route**; KYC for Platinum/Apple Pay | Standard (no-KYC) / Platinum (verified) | None | n/a | $10 issue; **5% top-up** on standard (0% on Platinum); $0.30/tx; $0.15/decline; 2% on refunds; $5k/mo on standard | Long merchant blocklist (PayPal, Netflix, Uber…); **10 declines in a row or a >20% decline rate leads to permanent deactivation and a frozen balance** | None | No clear chargeback process; money stuck when a rule fires |
| **Other no-KYC (Bing Card, KemyCard…)** | Custodial prepaid, often Telegram-bot-sold | No-KYC tiers that tend to become KYC'd | Tier = issue price / limit / Apple Pay | None | n/a | Bing: $25 issue, 2% top-up, 1.5% cross-border, **3% decline fee** | Bot menus; card data often **sent in chat** | Rare | KYC demanded before a refund or a withdrawal of the remaining balance |
| **Blowfish** (Pufferfish) | PiggyBank's own card issuer (owner, 2026-11-20). No public API documentation found; see `docs/product/ISSUER_REQUIREMENTS.md`. | | | | | | | | |

Takeaways for PiggyBank:
- The market pays rewards in its own token (CRO, BNB, ETHFI, GNO, PLU) to prop up the token. Users read that as a risk. **Paying in USD-value points that redeem 1:1 to statement credit or USDC is a real differentiator.**
- No-KYC competitors are expensive and fragile: 5% top-up (SolCard), 2% top-up plus 3% decline fees (Bing). **A flat 4% with zero spend, FX, decline or swap fees is competitive if it is honestly "the only fee".**
- The #1 complaint everywhere is frozen funds plus silent support, ahead of fees and declines. **PiggyBank's trust edge = a written freeze policy, visible case status, SLAs and published freeze stats.**

---

## 2. What wins trust, and the failure modes to avoid

### Trust builders (do all of them)
1. **One fee, shown before every confirm.** Show the exact USD that will land on the card. Never "up to" or "from".
2. **Rewards in plain dollars.** "You earned $1.24". Points are shown with their dollar value next to them.
3. **Instant, specific notifications.** Every authorization, decline (with the reason and the fix), refund, top-up and freeze reaches Telegram within seconds.
4. **A self-serve freeze that is instant and reversible.** The user can freeze from the bot in one tap, with no login wall.
5. **A visible case status when we act on an account.** The user sees what happened, why (category), what we need, the deadline and who is handling it.
6. **A public status page** for authorizations, top-ups per chain, the bot and the web app, with incident history.
7. **A transparency page:** total card balances against funds held (monthly), deposit wallet addresses, freeze and dispute stats, and the support SLA we actually hit.
8. **Disputes without fees,** with a timeline.
9. **Never ask for secrets.** The bot never asks for a PIN, CVV, seed phrase or Telegram code, and says so in /start and in the footer of every security message.
10. **One official bot, one domain, one channel.** Show an anti-phishing note and an "is this really PiggyBank?" checker (/verify @handle).

### Failure modes seen in the market (design against each)

| Failure | Who | PiggyBank rule |
|---|---|---|
| Card blocked "for compliance" with funds frozen for weeks and template replies | Bybit, KAST, RedotPay | Freeze policy (§3.12): a reason category is always shown; first human reply in 24h; decision in 5 business days or escalation; remaining balance returned to the source except under a legal hold. |
| KYC or a "review" demanded before a refund or a balance withdrawal | Bing, SolCard, KAST | Publish exactly when extra checks can happen (§3.12). The no-KYC promise is stated with its limits, never implied as unconditional. |
| Upfront fees to open a dispute | RedotPay | Disputes are always free. A denied dispute costs nothing. |
| Decline fees, refund fees, and auto-deactivation after N declines | KAST, SolCard, Bing | No decline or refund fees. Velocity rules **warn first**, then soft-lock (frozen, balance safe), and never deactivate silently. |
| Rewards locked, non-withdrawable or converted into an opaque token | KAST (KPU), MetaMask, Bybit | Points have a fixed published dollar value. Points earned are never wiped by a policy change; changes only affect future earning, with 30 days' notice. |
| Rewards zeroed when a stake or subscription lapses | Crypto.com | A tier downgrade keeps all earned points and gives a 30-day grace. |
| Card data leaked; forced 3DS after a breach | Gnosis Pay | Never store a PAN (the issuer vault holds it). Minimise PII (no-KYC helps). 3DS is on by default. Write the breach runbook now. |
| Product shut down at short notice | Gnosis Pay, Nexo physical | Wind-down promise on the transparency page: 60 days' notice, and balances withdrawable for 12 months. |
| Pre-auth merchants decline (gas, hotels, car rental) | Coinbase, Binance, Bitget | Say so up front. Show a "hold" explanation in the decline message. Track decline rate by MCC on Admin. |
| Phishing bots and fake support DMs | Telegram ecosystem | Support never DMs first. Show a verified-handle list and /verify. |

---

## 3. PiggyBank feature spec

### 3.1 Tiers (P0)

Brand: black, pink, grey and white, with a pig mascot. Names follow the pig/vault story. Defaults are editable in Admin > Tiers (versioned, take effect from a set date, audited).

| | **Piglet** (Tier 1) | **Truffle** (Tier 2) | **Vault** (Tier 3) |
|---|---|---|---|
| Physical | Pink PVC, numberless | Black PVC, numberless | Black metal, laser-engraved, numbered 001 to 100 |
| Virtual | Instant on sign-up (1 primary + up to 2 extra) | Up to 5 + disposable single-use | Up to 10 + disposable |
| Points per $1 settled spend (default) | 1 pt | 2 pts | 4 pts |
| Dollar value of earn (at 1 pt = $0.005) | 0.5% | 1.0% | 2.0% |
| Monthly earning cap (default) | 5,000 pts ($25) | 20,000 pts ($100) | uncapped (fraud review above 100k pts/mo) |
| Concierge discount | 25% (standard) | 25% + priority queue | 25% + priority + dedicated agent, black car included |
| Referral share (default, of referred settled spend, paid in points) | 0.25% | 0.40% | 0.60% |
| Card limits (default, also set by the issuer program) | $2,500/day, $10k/mo | $10k/day, $50k/mo | $25k/day, $150k/mo |
| Support | Bot + chat, 24h first reply | 8h | 2h, named agent |
| **Qualify by spend** | Default on sign-up | $5,000 settled spend in a trailing 90 days | $25,000 in a trailing 90 days **and** a free numbered unit (waitlist otherwise) |
| **Or paid upgrade** | n/a | $99/yr (default) | $799 one-time for the metal card + 12 months of Vault (default), only while units remain |
| Downgrade | n/a | Reviewed on the 1st of each quarter; 30-day grace; paid terms never downgrade early | Same; the metal card stays the user's, and a downgraded user keeps the card and Truffle earn |

Rules:
- Tier evaluation runs nightly. Upgrades apply instantly, with a peak moment: pig animation and "You're Truffle now" in the bot.
- Downgrades are evaluated only at the quarterly review, with a 30-day notice message.
- Vault is a numbered, scarce SKU. The inventory table has 100 rows. The user picks an available number (P1) or gets the next one. The number is engraved, and fulfilment is tracked (ordered, engraved, shipped, activated).
- Paid upgrades are paid from the card balance or by crypto using the same funding quote. Tier fees are fees, so the 4% funding fee applies to crypto paid for them. **Show it.**
- Owner decision D3: paid-upgrade prices.

### 3.2 Points (P0)

- **Unit:** 1 point = $0.005 when redeemed as statement credit (200 pts = $1). The rate is published and fixed. Changes apply only to future earning, with 30 days' notice.
- **Earn on:** settled card purchases (clearing), in USD.
- **No earn on:** funding, ATM or cash, quasi-cash and money transfer (MCC 4829, 6050, 6051, 6540), gambling (7995, 7800 to 7802), securities and crypto purchases (6211), tier fees, P2P, or fees and refunds.
  - The list lives in `reward_mcc_exclusions` and is editable.
- **Lifecycle:** `pending` at authorization, then `confirmed` at clearing, then `available` 7 days after clearing (the refund window, default).
  - The bot shows pending and available separately.
- **Expiry:** none while the account is active. Points expire after 12 months with no card spend, after warnings at 30 days and 7 days.
- **Clawback:**
  - On refund or reversal, the matching points are removed proportionally (a partial refund means partial points).
  - On a chargeback the user wins, the points for that transaction are removed.
  - If points were already redeemed, the balance can go negative and is netted from future earning.
  - We never debit the card balance for a points shortfall, except for confirmed abuse (Admin action, audited).
- **Redemption (P0):**
  1. Statement credit to the card balance, at 200 pts = $1, minimum 1,000 pts ($5), instant.
  2. Crypto: USDC/USDT to a whitelisted address at the same value, minimum $20, network fee shown. This option is **P1**, depending on the withdrawal policy decision (D5).
- **Redemption (P1):**
  3. Concierge credit at **1.25x** value (200 pts = $1.25 toward a concierge order).
  4. Merch: the PiggyBank shop (hoodies, pig plush, metal card stand) at catalog point prices.
- **Anti-abuse:**
  - No earn on transactions refunded within 7 days.
  - Merchant-loop detection (the same merchant ID with buy, refund, buy patterns).
  - Self-merchant detection (a merchant descriptor linked to a user's referral or wallet graph).
  - A per-user daily earn ceiling (default 10,000 pts) triggers review, not a block.
  - Device and funding-wallet clustering across accounts.
  - Points are non-transferable. Admin can hold a user's points (reason required, audited, user notified).
- **Owner decision D2:** reward rates against margin. Earn is funded from the 4% fee plus the issuer's interchange share. At the defaults, worst-case Vault costs 2% plus referral 0.6%. Confirm the issuer's cost per dollar before launch.

### 3.3 Card controls (P0 unless marked)

- Freeze and unfreeze (instant, from the bot or web, no step-up to freeze; step-up to unfreeze).
- Per-card limits: per transaction, daily and monthly, within the tier cap.
- Channel toggles: online, in-store, contactless, ATM (if the issuer supports ATM), and foreign merchants.
- Merchant category blocks: gambling, adult, crypto exchanges, subscriptions (presets plus a custom MCC list). Block one merchant from a transaction ("Block this merchant").
- Virtual cards: create, name, colour (from the tier palette), set a limit, delete. **Disposable single-use cards** (auto-terminate after the first clearing) from Truffle up. Merchant-locked cards (P1).
- Apple Pay and Google Pay push provisioning (**P1**, on the roadmap and issuer-dependent). Until then, the "Add to wallet" button shows "Coming soon" with a notify-me toggle.
- PIN view and change for physical cards through the secure web view only.
- Replace card: lost, stolen or damaged. Lost or stolen terminates the old card instantly and issues a virtual card immediately.
- 3DS: on by default. The OTP or approval is delivered **in the bot** (Approve/Decline buttons with the merchant and amount) where the issuer supports out-of-band 3DS; otherwise the issuer's SMS/email path is used.

### 3.4 Notifications (P0)

Every event goes out on the bot plus email (if added) plus a web in-app toast. Entries live in notification preferences, and money and security entries are locked on (per definition-of-done).

| Event | Message pattern (bot) |
|---|---|
| Authorization approved | "🐷 $42.18 at UBER *TRIP · Card ··  Piglet Virtual · Balance $317.40" (buttons: Not me / Block merchant / Details) |
| Declined | "Declined: $89.00 at SHELL 1234. **Reason: this merchant places a hold larger than your balance.** Fix: top up $60+ or pay inside." (buttons: Top up / Why? / Support) |
| Refund or reversal | Amount, merchant, the new balance and the points removed |
| Top-up detected / confirmed / credited | 3 stages with confirmations n/N and the ETA |
| Card frozen, unfrozen, replaced or shipped | Including who did it (you, PiggyBank, the issuer) |
| 3DS challenge | Approve/Decline with a 5-min expiry |
| Low balance | A threshold the user sets (default $25) |
| Points available, tier change or expiry warning | |
| Security: new device or web session, failed reveal attempts | Locked on |
| Dispute and case updates | Locked on |

**Decline reason map (P0).** Issuer codes are normalised into these, and each has a plain reason plus the next step:

| Code | Plain reason | Next step |
|---|---|---|
| insufficient_funds | Not enough balance | Top up (shows the shortfall + 4% gross-up) |
| card_frozen | You froze this card | Unfreeze |
| limit_exceeded | Over your daily/monthly limit | Raise the limit (within the tier) |
| mcc_blocked_user | You blocked this category | Allow once / edit blocks |
| mcc_blocked_program | This category isn't supported on PiggyBank | Link to the list |
| merchant_blocked | You blocked this merchant | Unblock |
| channel_disabled | Online/ATM/foreign is turned off | Turn on |
| wrong_cvv / wrong_expiry / wrong_pin | Card details entered wrong | Check them in the secure view |
| 3ds_failed | Verification not completed | Retry and approve in the bot |
| avs_mismatch | Billing ZIP didn't match | Shows the billing address to use (from the issuer) |
| preauth_hold | The merchant pre-authorises more than the price (gas, hotel) | Pay inside / top up |
| fraud_suspected | Paused for your safety | "Was this you?" Yes/No buttons; Yes retries |
| issuer_unavailable | Card network issue on our side | Link to the status page; retry in a few minutes |
| other | Declined by the merchant's bank | Support button with the transaction pre-attached |

### 3.5 Disputes (P0)

- Flow: start from the transaction (bot or web), then pick a reason (not me / not received / not as described / double charge / wrong amount / cancelled subscription still charged), then add evidence (file upload in the web view), then confirm.
- A "Not me" dispute auto-freezes the card and offers a replacement.
- The status timeline shows submitted, sent to the issuer, merchant responded, decision, and money returned. Every change notifies the user.
- **Free, always.** We show the network deadline: "You have until 14 Feb to dispute". Provisional credit follows issuer policy (owner decision D6).

### 3.6 Spend analytics and statements (P0 basic, P1 rich)

- **P0:**
  - A transaction list with search and filters (card, date, status, category).
  - A monthly statement PDF: opening and closing balance, top-ups with fees, spend, refunds and points.
  - CSV export with columns: date, posted date, merchant, MCC, category, amount, currency, card last-4 label, status, points, and a running balance.
- **P1:**
  - A category breakdown donut by month.
  - Month-over-month comparison.
  - Top merchants.
  - Subscriptions detected (recurring merchants), with a "Block this subscription" shortcut.
  - "Fees paid this year" (only the funding fee, a deliberately honest line).
- The bot command /spend shows this month in categories and the top 3 merchants, plus a Mini App link.

### 3.7 Funding (P0)

- **Assets:** BTC, ETH, USDT, USDC, plus the majors the processor supports (SOL, TRX, BNB, LTC, XRP, DOGE, TON). Each shows its supported networks explicitly (USDT on TRC20 / ERC20 / Solana / TON…).
  - The list lives in `funding_assets` with min deposit, confirmations, enabled flags and a maintenance banner per chain.
- **Conversion:** to USD through stablecoins. A quote locks the rate for **15 min** (default).
- **Quote screen (always before the address is shown):**
  ```
  You send        0.01530 BTC   (≈ $1,041.67)
  Funding fee     4%            −$41.67
  Arrives on card               $1,000.00
  Rate locked for 14:59 · Network fee is paid by your wallet
  [Confirm and show address]
  ```
  - There are two modes: "I want $X on my card" (gross-up: send X / 0.96) and "I'm sending Y".
  - The fee is never hidden in the rate. There is no spread on top of the 4%. The rate source is shown ("rate from <provider>").
- **Address:** a unique deposit address per user, per asset and network. Show a QR code, a copy button, and a warning naming the network ("Only send USDT on TRON (TRC20). Other networks = lost funds."). Memo/tag assets require a memo or are not offered.
- **States:** awaiting, then detected (0/N confirmations), then confirming, then credited. Each change notifies the user.
- **Edge cases:**
  - Expired quote: the deposit is credited at the live rate, with the user notified before crediting when the rate moved more than 2% against them (default), via Accept/Refund buttons.
  - Under- or overpayment: credited at the actual amount, with the fee taken on what arrived.
  - Wrong network on a supported chain: recovery case (manual, P1).
  - Dust below the minimum: held until the total reaches the minimum.
- **Compliance screening:** each incoming deposit is screened for sanctions and stolen funds by a chain-analysis provider. A flagged deposit is **held, not confiscated**, the user is told, and a case opens (§3.12).
- **Withdraw / cash out of card balance (P1, owner decision D5):** default to USDC/USDT out to a whitelisted address with a 24h cool-down on new addresses, the network fee shown, and no PiggyBank fee.
- **Undo window:** a quote can be cancelled any time before funds are sent. Statement-credit redemptions can be undone within 10 minutes if unspent.

### 3.8 Referral (P0, already live: map the current mechanics into this model)

- Each user has a personal code and link (`t.me/piggybankcardsbot?start=ref_<code>`) and a share card image generator (pig mascot plus the code).
- **Lifetime earnings:** a percentage of the referred user's settled spend, by the referrer's tier (§3.1), paid in points (or USDC if the existing live program pays crypto; keep its current rules and migrate the history).
- Earnings follow the same pending, confirmed and available lifecycle and clawbacks as spend points.
- **Anti-abuse:**
  - Self-referral blocked (the same device, funding wallet, IP cluster or payment-instrument graph).
  - Referred accounts need $100 settled spend before they count as "active".
  - A sudden burst of referrals triggers review.
- **Dashboard:** invited, active, this month's earnings and lifetime earnings. No referred user's identity is shown, only an alias like "Pig #4821".
- **Leaderboard (P1, opt-in):** monthly top 20 by active referrals, with pseudonymous handles and a mascot avatar. Prizes (default): #1 gets a free Vault upgrade if a unit is available, #2 to #5 get 50k pts. Users can hide themselves, and earnings are shown as ranges, not exact amounts.

### 3.9 Concierge integration (P0 link-out, P1 full)

- **P0:** from the bot, /concierge opens a request form (category, details, dates, budget). It creates a `concierge_order` and routes to the concierge team's Telegram (existing white-label service).
  - The quote is shown in-bot: "Retail $612 · Your price $459 (25% off)". Pay from the card balance (or redeem points at 1.25x), confirm, then the order is fulfilled.
  - Categories: flights, hotels, Airbnb, food delivery, rideshare, car rental, black car, subscriptions.
- **P1:**
  - The concierge admin portal posts quotes and status back through the API.
  - Order statuses: requested, quoted, accepted, paid, fulfilled, completed / refunded.
  - Ratings, receipts and re-order.
- **Money rule:** the quote has an expiry, and payment is a "money action" (confirmation plus step-up above $500 default).
  - If fulfilment fails, it is refunded to the card balance automatically within 24h.

### 3.10 Status page (P0)

- Lives at `status.piggybank.cards`, a separate host so it survives app outages.
- Components: card authorizations, top-ups per chain (BTC, ETH, TRON…), Telegram bot, web app, concierge, issuer, email.
- Data comes from synthetic checks every minute plus the authorization success rate (an auto-incident when approvals drop more than 3σ).
- Incidents are created by Admin or the `/incident` bot command (§4.6) and pushed to the public Telegram status channel.
- Shows 90-day uptime per component.

### 3.11 Transparency page (P0, monthly figures from P1)

Lives at `piggybank.cards/transparency`. It shows:
1. **Fees, the whole list:** 4% funding fee; $0 spend, FX, swap, decline, dispute or refund fees; tier and card prices; any network-imposed charges once confirmed (see D4).
2. **Custody:**
   - Where card balances sit (the issuer's program account) and which entity holds them.
   - Our deposit wallet addresses (hot and cold), on-chain verifiable.
   - What we never do (lend out balances).
3. **Monthly attestation (P1):** total user card balances, plus points liability, plus pending top-ups, against funds held (issuer program balance plus wallets), with the as-of date. Third-party attested later (P2).
4. **Account actions report (monthly):** accounts frozen, by reason category; median time to resolution; % returned to the user; disputes opened, won and lost.
5. **Support SLA actually achieved** (first reply, resolution) per tier.
6. **Incident log** (links to the status page) and the **wind-down promise** (60 days' notice, 12-month withdrawal window).
7. **Security:** no PAN stored by PiggyBank, the 3DS default, a bug bounty contact (security.txt), and the last pentest date (P2).
8. **Rewards terms changelog:** every change to rates or exclusions, with its effective date.

### 3.12 Support, pause, lost card and the account-action policy (P0)

- **Support channels:**
  - /support in the bot opens a ticket thread. The bot relays to the agent console, and agents reply from Admin; the bot delivers the reply with the agent's first name.
  - Web chat in the Mini App and web.
  - Email.
  - Every ticket auto-attaches the account, recent transactions and the last decline (with user consent shown).
- **SLA defaults:** first reply in 24h / 8h / 2h by tier. Money stuck = priority P1 regardless of tier.
- **Pause (holiday mode):** freezes all cards for a chosen period (1 day to 90 days) with auto-unfreeze. Subscriptions can be allowed through (P1).
- **Lost card flow** (/lost):
  - One tap to "Freeze now" (no step-up).
  - Then "Found it" (unfreeze) or "It's gone".
  - "It's gone" terminates the card, issues a new virtual card instantly, offers a physical replacement (fee per D3), and lists recent transactions to dispute.
- **Account-action policy (published):**
  - When PiggyBank or the issuer restricts an account, the user immediately sees a case card: what is restricted, the reason category (unusual activity / funds source check / issuer request / legal order), what we need, the response deadline and the case number.
  - First human reply within 24h. A decision within 5 business days or a written update with a reason.
  - Unless a legal hold forbids it, the remaining balance is returnable to the user's original source or verified wallet.
  - Extra checks can be triggered by named events only: a flagged deposit, chargeback abuse, an issuer request, a legal order, or limits above the no-KYC program ceiling. They are listed publicly.

### 3.13 Security and account (P0)

- **Identity:** a Telegram account is the primary login.
- **Recovery:** at onboarding the user sets a 6-digit **spending PIN** (web view) and gets **recovery codes** (10 one-time codes, download or copy). An email address is optional and recommended. A passkey on the web is P1.
  - Recovery when the Telegram account is lost = a recovery code, a new Telegram link, and a 48h hold on money-out.
- **Step-up (PIN or passkey in the web view) is required for:**
  - revealing card details
  - unfreezing
  - raising limits
  - adding a withdrawal address
  - withdrawals
  - concierge payments above $500
  - changing email or recovery
  - linking a new Telegram account
- **Sessions:** a web session list with revoke-all. A new-session alert in the bot.
- **Data minimisation:**
  - PiggyBank stores no PAN or CVV (the issuer vault does), only last-4, the token ref and the expiry month/year.
  - Shipping addresses for physical cards are encrypted at the column level and purged 90 days after delivery confirmation (default).
- **Admin:** SSO plus a hardware key or passkey. Two-person approval for manual balance adjustments above $250, for releasing holds, and for changing tier rules.

### 3.14 Roadmap items (P2)
- Reward multipliers by category (e.g. 3x on food delivery) and boosted-merchant offers.
- Family/sub-cards with allowances.
- An on-chain proof-of-liabilities Merkle tree.
- A savings "piggy" jar that rounds up spare change into USDC.
- Multi-currency display.

---

## 4. Telegram bot spec (@piggybankcardsbot)

Architecture: a webhook bot (no long polling) plus a **Mini App** (`app.piggybank.cards`, opened as a Telegram Web App) for anything sensitive or rich. The bot is a thin client of the PiggyBank API; it never talks to the issuer directly.

### 4.1 Commands (set via setMyCommands, localised later)

| Command | What it does |
|---|---|
| /start [ref_code] | Onboarding or the home menu. Shows the anti-phishing note. |
| /home | Main menu (inline keyboard) |
| /balance | Card balance, pending, points (with $ value), tier progress |
| /topup | Pick the asset, then the network, then the amount mode, then the **quote with the 4% fee**, then Confirm, then the address + QR |
| /cards | List cards, each with Freeze/Unfreeze, Limits, Details (Mini App), Rename |
| /newcard | Virtual / disposable (tier-gated) |
| /freeze | Freeze all, or choose a card (no step-up) |
| /lost | Lost-card flow (§3.12) |
| /pause | Holiday mode |
| /tx | Last 10 transactions, with paging and per-transaction buttons (Dispute, Block merchant) |
| /spend | This month's analytics summary |
| /statement | Choose a month, then a PDF or CSV delivered as a document (no PAN inside) |
| /rewards | Points, pending vs available, Redeem (statement credit / concierge / merch) |
| /tier | Current tier, progress bar to the next, Upgrade (paid) |
| /refer | Link, share card, earnings, leaderboard |
| /concierge | New request, my orders |
| /alerts | Notification preferences (money and security locked) |
| /support | Open or continue a ticket |
| /status | Current status summary plus a link |
| /verify @handle | Tells the user whether a handle is official PiggyBank |
| /settings | Email, recovery codes, sessions, language, link web login |

The home menu (inline, ≤ 6 buttons per Hick's law) has: 💰 Balance · ➕ Top up · 💳 Cards · 🎁 Rewards · 🛎 Concierge · ⋯ More. The rest live under More.

### 4.2 Sign-in and linking
- **Bot-first sign-up:** /start creates the account keyed to the Telegram `user.id`, never the username, which can change.
  - The Mini App is opened for the PIN, recovery codes and terms acceptance.
- **Web sign-in, option 1:** Telegram Login (the current OIDC flow).
  - Register allowed origins in BotFather > Login Widget.
  - Verify the `id_token` against `https://oauth.telegram.org/.well-known/jwks.json` (`iss`, `aud` = the bot ID, `exp`, and the server `nonce`).
  - Set COOP to `same-origin-allow-popups`.
  - If the legacy widget is used instead, verify the HMAC-SHA256 hash with the key SHA256(bot_token) and reject when `auth_date` is older than 5 min.
- **Web sign-in, option 2:** a one-time code.
  - The web shows an 8-character code (or a QR code that deep-links into the bot: `/start login_<nonce>`). The user confirms in the bot: "Sign in on Chrome · Toronto? Approve / Deny".
  - The code expires in 2 min, is single-use and is bound to the web session nonce.
  - Codes are only ever *shown on the web and approved in Telegram*, never typed into chat.
- **Mini App auth:** validate `initData` server-side on every API call.
  - secret = HMAC_SHA256(key="WebAppData", msg=bot_token), then the hash = HMAC_SHA256(secret, data_check_string).
  - Reject when `auth_date` is older than 1h for reads and 5 min for money actions.
  - Then exchange it for a short-lived API session (15 min, refresh while open).
- **No passwords in chat, ever.** The PIN is entered only in the Mini App or web, in a masked keypad.

### 4.3 Viewing card details safely
- The "Details" button opens the Mini App's **reveal screen**.
  - It needs a step-up PIN, then loads the **issuer-hosted secure iframe** (or the issuer's encrypted card-data token rendered client-side), so the PAN never touches PiggyBank servers and stays out of PCI scope.
- Shows the PAN, expiry and CVV with copy buttons, auto-hides after 60s, and has a blur overlay when the app is backgrounded.
  - A "Revealed card ··  1234 at 14:02" alert is sent to the bot.
- Rate limits: 5 reveals per hour per user. 3 wrong PINs lock reveal for 15 min and alert the user.
- **The PAN is never sent in a message, file, log or notification.** Telegram cloud chats are not end-to-end encrypted, and the chat history persists on every device. A lint and test assert that no 13 to 19 digit Luhn-valid string ever leaves the bot service.

### 4.4 Money actions and confirmations
- Every money action (top-up quote, redemption, concierge payment, withdrawal, tier purchase, limit increase) is a **two-step confirm**:
  1. A summary message with the exact amounts and fee, and [Confirm] [Cancel].
  2. The callback data carries a single-use server-side nonce (expires in 60s), so replaying the callback does nothing.
- Above the thresholds (default $500, or any withdrawal), Confirm opens the Mini App for the PIN.
- Confirmed messages are **edited in place** to their final state ("✅ Redeemed 2,000 pts → $10.00 on card"). The buttons are removed, so stale ones can't be tapped.
- **Undo** where possible: statement credit within 10 min if unspent, and a quote any time before funds are sent.

### 4.5 Alerts, rewards and support handoff
- Alerts use the event templates in §3.4. They are sent via a queue with per-chat throttling (≤ 1 msg/s per chat, ≤ 30 msg/s global; broadcasts are spread or use paid broadcasts).
  - Low-priority alerts (points, tips) are batched into a daily digest when the user chooses that.
- Support:
  - /support creates a ticket.
  - The user's messages are relayed to the Admin agent console, and agent replies come back as "Ayesha (PiggyBank Support): …".
  - The user can upload files.
  - "Talk to a human" is always available.
  - A bot FAQ answers first with 3 quick buttons, but never blocks escalation.
  - When a ticket is opened from a transaction or decline, it is pre-attached.

### 4.6 Admin commands (allowlisted Telegram IDs + a linked Admin account with MFA)

| Command | Action | Guard |
|---|---|---|
| /a_user <id or @handle> | Summary: tier, balance, cards, open cases | Read-only |
| /a_tx <tx_id> | Transaction plus the raw issuer event | Read-only |
| /a_freeze <user> <reason> | Freeze the account's cards (safety action) | Confirm; audited; user notified |
| /a_unfreeze | Prepared only; completed in the web Admin | Web MFA |
| /a_stats | Today: sign-ups, top-ups, volume, approval rate, top decline reasons | Read-only |
| /a_incident open/update/resolve <component> <text> | Status page plus channel post | Confirm |
| /a_broadcast | Draft, then preview, then Confirm. Sent throttled to opted-in users only | Two-person for more than 1,000 recipients |
| /a_case <id> | View or reply to a support/freeze case | Audited |

Balance adjustments, hold releases, tier rule edits and refunds are **web Admin only**, with two-person approval above the thresholds.

### 4.7 Bot security model
- **Webhook:**
  - Use `setWebhook` with `secret_token`. Compare the `X-Telegram-Bot-Api-Secret-Token` header in constant time, and reject with a 401 without processing.
  - HTTPS only, on a random webhook path, with `allowed_updates` limited to message, callback_query, pre_checkout (if used) and my_chat_member. Drop pending updates on deploy.
- **Idempotency:** store `update_id` (TTL 24h) and skip duplicates. Callback nonces are single-use.
- **Rate limits:**
  - Per user: 30 updates/min. Money actions: 5 per 10 min. Reveals: 5 per hour. Login approvals: 5 per 10 min.
  - Per IP on the web API.
  - On breach, send a friendly "slow down" reply and log a security event.
- **Bot token:** kept in a secrets manager, never in the repo, and rotated on any suspicion (BotFather /revoke). Admin IDs come from env plus the database, not from code.
- **Group chats:** the bot works only in private chats. In groups it replies "DM me" and leaves.
- **Content:**
  - No PAN or full addresses in messages. Amounts and last-4 only.
  - Messages carry no clickable deep links to external domains other than `piggybank.cards`.
  - Every security message ends with the footer: "PiggyBank will never ask for your PIN, CVV or Telegram code."
- **Logging:** redact tokens, initData hashes and PII. Every bot action writes `audit_log` (actor = telegram_user_id, action, before/after).

---

## 5. Data model and issuer adapter

### 5.1 Core tables (Postgres; money is stored as integer cents, crypto as integer base units plus decimals)

```
users(id, telegram_user_id UNIQUE, telegram_username, status[active|restricted|closed], tier_id, tier_source[spend|paid|admin], tier_paid_until, email NULL, pin_hash, recovery_codes_hash[], risk_score, referral_code UNIQUE, referred_by_user_id NULL, created_at)
telegram_links(user_id, telegram_user_id, linked_at, unlinked_at, method[bot|recovery])
web_sessions(id, user_id, device, ip_hash, created_at, last_seen_at, revoked_at)
login_challenges(nonce PK, code, web_session_hint, approved_by_tg_id, expires_at, used_at)
step_up_events(id, user_id, purpose, method[pin|passkey], success, created_at)

tiers(id, key[piglet|truffle|vault], name, version, effective_from, points_per_usd, monthly_earn_cap_pts, referral_bps, limits_json, perks_json, qualify_spend_90d_cents, paid_price_cents, paid_term_days, max_units NULL)
tier_changes(id, user_id, from_tier, to_tier, reason[spend|paid|downgrade|admin], effective_at, notice_sent_at)
vault_units(number 1..100 PK, user_id NULL, status[available|reserved|engraving|shipped|activated], reserved_at)

cards(id, user_id, issuer_card_id UNIQUE, type[virtual|physical|disposable], tier_design, nickname, last4, exp_month, exp_year, status[active|frozen|terminated|pending_ship|shipped], frozen_by[user|admin|issuer|system] NULL, created_at)
card_controls(card_id PK, per_tx_cents, daily_cents, monthly_cents, online, in_store, contactless, atm, foreign, blocked_mccs int[], blocked_merchant_ids text[])
card_shipments(id, card_id, address_enc, carrier, tracking, status, delivered_at, address_purge_at)

ledger_accounts(id, owner_type[user|program|fees|rewards|referrals|suspense], owner_id, currency)
ledger_entries(id, txn_group_id, account_id, amount_cents (+/-), kind, ref_type, ref_id, created_at)   -- double-entry; sum per txn_group = 0; append-only
balances_view (materialised: available, pending_holds per user)

funding_assets(id, symbol, network, decimals, min_deposit, confirmations, enabled, maintenance_note)
deposit_addresses(id, user_id, asset_id, address, memo NULL, provider_ref, created_at)
funding_quotes(id, user_id, asset_id, mode[target_usd|send_amount], send_amount, rate, gross_usd_cents, fee_bps=400, fee_cents, net_usd_cents, expires_at, status[open|used|expired|cancelled])
funding_deposits(id, user_id, asset_id, tx_hash, amount, confirmations, quote_id NULL, screening_result[clear|review|blocked], status[detected|confirming|held|credited|refunded], credited_cents, fee_cents, credited_at)
withdrawals(id, user_id, asset_id, address, amount, network_fee, status, address_added_at, cooldown_until)

transactions(id, user_id, card_id, issuer_tx_id UNIQUE, type[auth|clearing|refund|reversal|atm|fee], status[pending|settled|declined|reversed], amount_cents, currency, merchant_name, merchant_id, mcc, country, decline_code NULL, decline_reason_key NULL, auth_at, settled_at, raw_event_id)
disputes(id, user_id, transaction_id, reason, evidence_files[], issuer_dispute_id, status[draft|submitted|merchant_response|won|lost|withdrawn], deadline_at, provisional_credit_cents, timeline_json)

points_ledger(id, user_id, delta_pts, state[pending|confirmed|available|redeemed|expired|clawback|adjust], source_type[spend|referral|promo|redeem|admin], source_id, available_at, created_at)
reward_mcc_exclusions(mcc, reason, active)
redemptions(id, user_id, kind[statement_credit|crypto|concierge|merch], points, value_cents, status, undo_until, ref_id)

referrals(id, referrer_user_id, referred_user_id UNIQUE, code, active_at NULL, fraud_flag, created_at)
referral_earnings(id, referral_id, transaction_id, points, state, created_at)
leaderboard_optins(user_id, alias, avatar, opted_in_at)

concierge_orders(id, user_id, category, request_json, quote_retail_cents, quote_price_cents, quote_expires_at, paid_from[balance|points|mixed], status[requested|quoted|accepted|paid|fulfilled|completed|refunded|cancelled], vendor_ref, created_at)

cases(id, user_id, type[support|freeze|funds_review|dispute_help|recovery], priority, reason_category, status, sla_due_at, assignee_id, created_at, resolved_at)
case_messages(id, case_id, author[user|agent|system], body, attachments[], created_at)

notifications(id, user_id, event_key, channel[telegram|email|web], payload_json, status, sent_at)
notification_prefs(user_id, event_key, telegram, email, web, locked)

issuer_events(id, issuer, event_id UNIQUE, type, signature_ok, payload_json, received_at, processed_at, error)  -- inbox, idempotent
status_components / status_checks / incidents / incident_updates
audit_log(id, actor_type, actor_id, action, target_type, target_id, before_json, after_json, ip_hash, created_at)  -- append-only
admin_users(id, name, role, mfa, telegram_user_id NULL)
settings(key, value_json, version, updated_by, updated_at)  -- every editable default
```

Invariants (tested):
- Every money movement is a balanced `ledger_entries` group.
- The user card balance equals the ledger, and a nightly job reconciles it against the issuer's reported balance. A mismatch opens an incident.
- `transactions` and `issuer_events` are idempotent on issuer IDs.
- The points state machine allows only legal transitions.

### 5.2 Issuer adapter (TypeScript)

```ts
export type Cents = number; // integer USD cents
export type FundingModel = 'prefunded' | 'jit'; // prefunded: balance lives at issuer; jit: issuer asks us to approve each auth

export interface IssuerCapabilities {
  fundingModel: FundingModel;
  virtualCards: boolean; physicalCards: boolean; disposableCards: boolean;
  pushProvisioning: { applePay: boolean; googlePay: boolean };
  mccControls: boolean; merchantControls: boolean; channelControls: boolean;
  outOfBand3ds: boolean; secureDisplay: 'iframe' | 'encrypted_token' | 'none';
  disputesApi: boolean; atm: boolean;
}

export interface IssuerAdapter {
  readonly name: string;
  capabilities(): Promise<IssuerCapabilities>;

  // Cardholders and cards
  createCardholder(input: { externalUserId: string; tier: string; shipping?: Address }): Promise<{ cardholderId: string }>;
  issueCard(input: { cardholderId: string; type: 'virtual' | 'physical' | 'disposable'; design: string; limits: Limits; shipping?: Address; idempotencyKey: string }): Promise<IssuedCard>;
  getCard(cardId: string): Promise<IssuedCard>;
  freezeCard(cardId: string, reason: 'user' | 'admin' | 'fraud'): Promise<void>;
  unfreezeCard(cardId: string): Promise<void>;
  terminateCard(cardId: string, reason: 'lost' | 'stolen' | 'closed' | 'disposable_used'): Promise<void>;
  replaceCard(cardId: string, reason: 'lost' | 'stolen' | 'damaged'): Promise<IssuedCard>;
  setLimits(cardId: string, limits: Limits): Promise<void>;
  setControls(cardId: string, controls: { online: boolean; inStore: boolean; contactless: boolean; atm: boolean; foreign: boolean; blockedMccs: number[]; blockedMerchantIds: string[] }): Promise<void>;
  createSecureDisplaySession(cardId: string, viewer: { userId: string; ttlSeconds: number }): Promise<{ url?: string; token?: string; expiresAt: string }>; // PAN never returned
  pushProvisioning?(cardId: string, wallet: 'apple' | 'google', payload: unknown): Promise<unknown>;
  shipmentStatus?(cardId: string): Promise<{ status: string; carrier?: string; tracking?: string }>;

  // Money (prefunded model)
  creditCardholder(input: { cardholderId: string; amount: Cents; idempotencyKey: string; memo: string }): Promise<{ transferId: string }>;
  debitCardholder(input: { cardholderId: string; amount: Cents; idempotencyKey: string; memo: string }): Promise<{ transferId: string }>;
  getBalance(cardholderId: string): Promise<{ available: Cents; pending: Cents }>;
  getProgramBalance(): Promise<{ available: Cents }>; // for reconciliation + transparency

  // Transactions & disputes
  listTransactions(input: { cardholderId?: string; since: string; cursor?: string }): Promise<{ items: IssuerTransaction[]; next?: string }>;
  createDispute?(input: { transactionId: string; reason: DisputeReason; evidence: string[]; idempotencyKey: string }): Promise<{ disputeId: string }>;
  getDispute?(disputeId: string): Promise<IssuerDispute>;

  // Webhooks
  verifyWebhook(headers: Record<string, string>, rawBody: Buffer): boolean; // HMAC/signature + timestamp tolerance 5 min
  parseWebhook(rawBody: Buffer): IssuerEvent; // normalised below
}

// JIT model: issuer calls us; we must answer within the issuer's budget (typically ~1–2s; target p99 < 300ms)
export interface AuthDecisionHandler {
  decide(req: { cardId: string; amount: Cents; currency: string; merchant: Merchant; mcc: number; channel: 'online'|'pos'|'contactless'|'atm'; country: string; authId: string }): Promise<{ approve: boolean; declineCode?: DeclineCode; holdId?: string }>;
}

export type IssuerEvent =
  | { type: 'authorization.approved'; authId: string; cardId: string; amount: Cents; merchant: Merchant; mcc: number; at: string }
  | { type: 'authorization.declined'; authId: string; cardId: string; amount: Cents; merchant: Merchant; mcc: number; issuerCode: string; declineCode: DeclineCode; at: string }
  | { type: 'authorization.reversed'; authId: string; amount: Cents; at: string }
  | { type: 'transaction.cleared'; txId: string; authId?: string; amount: Cents; at: string }
  | { type: 'transaction.refund'; txId: string; originalTxId?: string; amount: Cents; at: string }
  | { type: 'chargeback.opened' | 'chargeback.won' | 'chargeback.lost' | 'chargeback.representment'; disputeId: string; txId: string; amount: Cents; at: string }
  | { type: 'card.status_changed'; cardId: string; status: 'active'|'frozen'|'terminated'; by: 'issuer'|'program'; reason?: string }
  | { type: 'card.shipped' | 'card.delivered' | 'card.activated'; cardId: string; tracking?: string }
  | { type: '3ds.challenge'; challengeId: string; cardId: string; amount: Cents; merchant: Merchant; expiresAt: string }
  | { type: 'balance.adjusted'; cardholderId: string; amount: Cents; reason: string }
  | { type: 'fee.charged'; cardholderId: string; amount: Cents; kind: string }; // must alert: our promise is zero spend fees
export type DeclineCode = 'insufficient_funds'|'card_frozen'|'limit_exceeded'|'mcc_blocked_user'|'mcc_blocked_program'|'merchant_blocked'|'channel_disabled'|'wrong_cvv'|'wrong_expiry'|'wrong_pin'|'3ds_failed'|'avs_mismatch'|'preauth_hold'|'fraud_suspected'|'issuer_unavailable'|'other';
// plus respond3ds?(challengeId, approve: boolean)
```

Processing rules:
- Webhooks land in `issuer_events` first (verify, store, ack 200 fast), then a worker processes them idempotently and in order per card.
- If a webhook is lost, the hourly `listTransactions` backfill catches up.
- The adapter is chosen by env (`ISSUER=fake|<name>`).

**FakeIssuer (P0, ships first):**
- A complete implementation backed by its own tables (`fake_issuer_*`), with deterministic test cards (Visa test BIN range, never real), and signed webhooks in the same format as production.
- A simulator page in Admin (and a CLI) that sends:
  - an approval
  - each decline code
  - a partial refund
  - a reversal
  - each chargeback lifecycle step
  - a 3DS challenge
  - a shipment and delivery
  - an issuer-initiated freeze
  - a `fee.charged` event
  - a webhook replay
  - out-of-order delivery
- **Conformance test suite:** the same tests run against FakeIssuer and against the real issuer's sandbox. This is the document we hand the issuer: "implement these endpoints/events and this suite goes green".
- Because the owner can modify the issuer portal, provide an **"Issuer requirements" appendix** (generated from this interface): the endpoints, webhook signing, secure-display iframe, out-of-band 3DS hook and JIT auth endpoint we need.

---

## 6. UX rules

### 6.1 House rules (apply in full)
Apply design-rules-reels.md and definition-of-done.md in full, across the web app, the Mini App, Admin and the bot copy.

Design kit tokens:
- An OKLCH palette from black, pink, grey and white.
- Alpha borders.
- Radius helpers (inner = outer − padding).
- Easing and duration tokens (micro-interactions 120 to 250ms, UI ≤ 300ms, ease-in-out).
- A stagger helper (30 to 50ms).
- `100dvh`.
- Inputs at ≥ 16px with `inputmode="numeric"` on amounts and PINs, and `autocomplete="one-time-code"` on codes.
- Hover only in `(hover: hover)`, `touch-action: manipulation`, and `overscroll-behavior: contain` on sheets.
- Targets ≥ 44px. prefers-reduced-motion plus a Pause-animations toggle.
- Dark mode shows depth with lighter surfaces.

The Telegram Mini App uses `themeParams` mapped onto the kit tokens, so it never looks foreign inside Telegram.

### 6.2 Fintech trust patterns (P0)
1. **Fees before confirm.** Every money screen shows "you send / fee / arrives" with the fee in its own row, never folded into the rate. The button text names the amount: "Confirm · $1,000.00 to card".
2. **Confirmations scale with risk:**
   - Freeze = one tap.
   - Spend-changing actions = a summary plus Confirm.
   - Money out or a reveal = a PIN.
   - Destructive actions (terminate card) = type-to-confirm ("terminate").
3. **Undo windows:** a toast with Undo (10 min) on redemptions, card deletion of a virtual card that is unused for 24h, and blocking a merchant. A countdown is visible.
4. **Skeletons everywhere** (balance, card stack, transactions list, quote) shaped like the content. Never a bare spinner. Optimistic UI for toggles (freeze shows frozen instantly and rolls back on failure with a message).
5. **Empty states, in plain words, with one action:**
   - "No transactions yet. Your first tap will show up here in seconds." [Top up]
   - "No points yet. Every dollar you spend earns points." [See how]
6. **Error states always give the next step:** "Top-up not seen yet. BTC usually takes 10 to 60 min. We'll message you the moment it lands." [Check address] [Support]. Never show raw codes; add the case/ref ID for support.
7. **Money is always shown the same way:** $1,234.56, tabular numerals, the currency on every amount, and crypto amounts with the network badge.
8. **Status honesty:** pending is labelled "Pending" with an ETA; balances show "Available" vs "Pending" separately.
9. **Staging the focus:** quote, confirm and reveal screens dim everything else. A single distinct primary CTA (Von Restorff).
10. **Peak-end moments:** top-up credited (the coin drops into the pig, a confetti tick), card activated, tier upgrade, points redeemed. Daily screens (transactions list, Admin rows) get **no** animation.
11. **Security cues:** a lock icon plus "Only you can see this. Hides in 60s" on the reveal screen. The anti-phishing footer on security messages. The last login shown in settings.
12. **Bot copy rules:**
    - The amount and merchant come first, then the balance.
    - Max 4 lines, then buttons.
    - Emoji used only as a status marker (🐷 approved, ⛔ declined, ✅ done, ⏳ pending).
    - Buttons ≤ 3 per row.
    - Messages are edited in place to final states rather than sending new ones.

### 6.3 Done checklist per feature
On top of definition-of-done.md, each feature needs:
- An e2e test against FakeIssuer, including the notification being queued.
- Playwright screenshots at 320 / 375 / 768 / 1280 / 1440, plus the Mini App at 360×640 inside Telegram's theme (light and dark).
- Long-number tests ($1,234,567.89, 18-decimal ETH).
- An audit-log entry for every money or control change.
- The Admin mirror view.
- A "What's new" line.

---

## 7. Social publishing: X, Telegram, Meta, TikTok, Reddit (owner requirement, added Nov 20)

A **Social** module in the PiggyBank Admin. It belongs to the PiggyBank build only; nothing is shared with other Almash brands.
- It generates a monthly calendar.
- Staff approve every post.
- It publishes through each platform's official API.
- It pulls the results back in to tune the next month.

**Nothing is ever published without an approval record.**

### 7.1 Calendar and approval (P0)

- **Monthly generation:** on the 20th of each month, a draft calendar for the next month is generated from:
  - the content pillars and format mix below
  - the product roadmap (launches, tier drops, Vault unit counts)
  - last month's performance (§7.5)
  - known dates (holidays, Bitcoin halvings and conferences)
- **Each post item holds:**
  - the channel(s)
  - the pillar and format
  - the caption, written per channel (X ≤ 280 chars or a thread; Threads ≤ 500; IG/FB long-form; TikTok title + hashtags)
  - hashtags (2 to 3 on X, up to 5 on IG; none forced on Telegram)
  - the media (a brief for Canva or the design team, or an uploaded asset)
  - the alt text
  - the link (UTM-tagged)
  - the required disclaimer, auto-inserted (§7.3)
  - the target publish time
- **Pillars and mix (defaults, editable):**

  | Pillar | Share | Examples |
  |---|---|---|
  | Product & how-to | 30% | "Top up with USDT in 60 seconds", how to freeze, numberless card reveal |
  | Rewards & perks | 20% | Points explainer, concierge savings examples ("Paid $459 instead of $612") |
  | Trust & transparency | 15% | Monthly transparency figures, status-page uptime, "how we handle a frozen account", fee breakdown |
  | Culture & pig mascot | 20% | Memes, pig mascot reels, crypto-culture moments (no price predictions) |
  | Community & referral | 15% | Leaderboard shout-outs (opt-in users only), referral reminders, AMAs |

  - **Format mix:** 40% short video (reels/TikTok/X video), 25% image or carousel, 20% text/threads, 15% Telegram-native (polls, AMAs, announcements).
- **Best time to post:** start from each channel's default windows (set in Admin, in the audience's main timezone). After 30 days, switch to per-channel times learned from our own engagement-by-hour data. Telegram posts never go out during quiet hours (22:00 to 08:00 local) unless they are an incident.
- **Approval queue:**
  - The states are: draft, then in review, then changes requested or approved, then scheduled, then published or failed.
  - Approvers are staff with the `social_approver` role.
  - The approver sees the **exact rendered preview per channel** (character counts, crop, disclaimer visible).
  - Approval is per post and per channel. Editing an approved post sends it back to review.
  - Posts that touch pillars like fees, rewards rates, promotions or giveaways need a **second approval** (owner or compliance role).
  - Audit log: who approved what, when, and the final text hash.
  - Unapproved items past their slot **don't post**; they turn into "missed slot" and staff are pinged.
- **Kill switch:** "Pause all scheduled posts" in Admin and as the bot command `/a_social_pause`. It is used during incidents, so promo posts don't go out while the status page is red. The pause also triggers automatically when any status component is in a major outage.

### 7.2 Channels and APIs

| Channel | How | Priority | Notes |
|---|---|---|---|
| **X** | X API v2 (OAuth 2.0 user context for the @PiggyBank account): text posts, threads (reply chain), image/video via media upload | P0 | **Cost: X moved to pay-per-use in Feb 2026; Basic $200/mo and Pro $5,000/mo are closed to new sign-ups.** Prepaid credits: about $0.015 per text post, **about $0.20 per post containing a URL**, $0.001 for owned reads. Budget: 120 posts/mo with 20 carrying links costs about $5.50 plus analytics reads of about $2, so **under $15/mo**. Rule: links only on posts that need them; use the pinned post/bio link otherwise. Set a monthly spend cap alert in Admin. |
| **Telegram channel** (announcements) and **group** (community) | Our bot is an admin of both; it posts approved items with `sendMessage`/`sendPhoto`/`sendVideo`/`sendPoll`, and pins launches | P0 | Free. The group gets anti-spam (new-member captcha, link filter, no DMs from "admins" warning pinned). The channel is the **official** source linked from the site and the /verify command. |
| **Instagram** | Instagram Graph API content publishing (Business/Creator account linked to a Facebook Page; `instagram_content_publish` after Meta App Review). Images, carousels, Reels | P0 | Respect the per-account 24h publishing quota (read `content_publishing_limit` before scheduling). |
| **Facebook Page** | Pages API (`pages_manage_posts`) | P0 | Same Meta app and Business verification. |
| **Threads** | Threads API (`threads_content_publish`, advanced access after App Review) | P1 | 250 posts/24h, 500 chars, ≤ 5 links per post. Long-lived tokens last 60 days: auto-refresh, and alert 7 days before expiry. |
| **TikTok** | Content Posting API, Direct Post | P1 | **An unaudited app can only post private (SELF_ONLY), with ≤ 5 users per 24h.** Apply for the audit at build time. Until it is approved, and if posting fails, **fall back to "download + checklist"**: the queue item becomes a task for a staff member, with the MP4 download, the caption copied, the hashtags, the music-rights check, the "Promotional content" toggle reminder, and a "Mark as posted + paste URL" step. Direct Post must follow TikTok's UX rules: show the creator nickname, a privacy selector with no default, interaction toggles off by default, the commercial-content disclosure, and the Music Usage confirmation. About 15 posts per creator per 24h. |
| **Reddit** | Reddit API (script app on the brand account), owned subreddit r/PiggyBankCards only | P2, optional | Post only in our own subreddit by default. Never auto-post into other communities (self-promotion rules and bans). Staff can hand-post AMAs. |

All tokens are stored in the secrets manager. Each channel has a health indicator (token valid, quota left, last publish) on the Social dashboard, and the system alerts on expiry or a publish failure. A retry with backoff is idempotent: the post ID is stored, so a post is never published twice.

### 7.3 Rules for crypto content (enforced by a pre-approval linter, P0)

**Platform policies (checked Nov 2026; recheck quarterly, owner of the task: the Social approver):**
- **Meta (FB/IG/Threads) ads:** ads for exchanges, trading, wallets, swapping or staking need Meta's **prior written permission** (licence-based). Payment methods and education can run without it. Organic posts fall under Community Standards (no scams, no misleading claims). **Default: organic only. No paid Meta ads until the permission question is answered (D10).**
- **X:**
  - Financial-services ad rules require advertiser approval for crypto exchanges, trading and wallets, varying by country.
  - Since **Mar 2026**, paid crypto partnerships (influencers) are allowed with the **Paid Partnership label**, but **not visible in the UK, EU or Australia**.
  - Banned: promised returns, token-sale promotion, unlicensed investment advice.
- **TikTok:**
  - Crypto ads are allowed only market by market, with local licensing and sign-off from a TikTok sales rep; 18+ only.
  - Banned: get-rich-quick framing, pyramid structures, too-good-to-be-true returns.
  - Organic brand posts must use the commercial-content disclosure.
- **Reddit:** crypto ads are a restricted category needing approval. Organic posting is subject to each subreddit's rules.
- **Geography default:** no paid or influencer crypto promotion targeted at the UK, EU or Australia (financial-promotion regimes). Organic posts are global.

**Required disclaimers.** They are auto-inserted by post type and cannot be removed by the writer, only by an approver with the compliance role:

| Post type | Disclaimer (short form on X; full form linked) |
|---|---|
| Any post mentioning crypto funding | "Crypto prices are volatile. Card balances are in USD after conversion. 4% funding fee applies." |
| Rewards / points / referral | "Points have no cash value except as stated in the Rewards Terms. Terms apply: piggybank.cards/rewards-terms" |
| Concierge savings | "Savings vs. public retail price at time of quote; availability varies." |
| Giveaways | "No purchase necessary. Official rules: [link]. Void where prohibited." Plus, for Canadian entrants, a skill-testing question is required before awarding a prize. |
| Paid influencer content | Platform paid-partnership label **plus** "#ad". |
| Card product | Card issuer/program-manager line once the issuer allows naming it (e.g. "The PiggyBank card is issued by …"). |

**Never say (the linter blocks these phrases; the approver can't override without a second approval):**
- Returns, "earn X% APY", "passive income", "guaranteed", "risk-free", "to the moon", price predictions, investment advice
- "Credit card", unless the issuer program is actually credit. Say "card", "debit" or "prepaid".
- "Anonymous" framed as evading tax, sanctions or law enforcement. Privacy messaging = "no paperwork to sign up", stated with the program's real limits (D1).
- "Zero fees" without "4% funding fee". The only fee is always named next to the claim.
- "Never declined" or "works everywhere" (promise "low declines on a US BIN" only with the measured approval rate from the transparency page).
- Naming users or showing balances without written opt-in.
- Fake scarcity. The Vault count shown must be the live inventory number.

### 7.4 Engagement and reply automation (P1)

- **Inbox:** mentions, replies, comments and DMs from X, IG, FB, Threads and TikTok (where the API allows) land in one Social inbox in Admin.
- **Auto-reply is allowed only for basic questions,** matched against an approved FAQ set:
  - fees
  - how to sign up
  - supported coins
  - where the official bot is
  - status
- **Each auto-reply:**
  - is clearly labelled, e.g. "🤖 Automated reply (AI): …"
  - uses approved FAQ text only, never generated claims about money, rates or accounts
  - links to the official bot or a help page
  - offers "a human will follow up" when the confidence is low
- **Never automate:**
  - anything about a specific account, frozen funds, disputes or complaints. These are routed to a human, with a "DM us via the official bot: @piggybankcardsbot (we never DM first)" template.
  - replies to journalists or regulators
  - anything during an incident (it switches to the incident template).
- **Scam defence:** auto-flag impersonator accounts and "support" scammers replying under our posts. The flags go into a report-queue task for staff, and the "we never DM first" reply is pinned.
- **Rate limits:** ≤ 1 auto-reply per user per thread, and ≤ 30 per hour per channel. On X, replies cost money, so cap them at about 300 a month by default.

### 7.5 Performance loop (P1)

- **Nightly pull:** impressions, engagement, link clicks, follows and video watch-through, from:
  - X owned reads
  - Instagram/FB/Threads insights
  - TikTok video query
  - Telegram (channel view counts, poll results, join/leave)
- **Attribution:** UTM links plus per-channel referral codes (`ref_x`, `ref_tg`, `ref_ig`…) tie posts to **sign-ups, first top-ups and activated cards**, which are the metric that matters, not likes.
- **Monthly report** (auto-generated on the 20th, before the next calendar):
  - the best pillar, format, time and hook per channel
  - cost per sign-up (X spend / attributed sign-ups)
  - the top 5 posts
  - what to drop
- The generator then shifts the mix by up to ±10 points per pillar toward the winners. That tuning shows up as a visible "why this calendar" note for the approver.

### 7.6 Competitor social research: what works

Observed patterns, from public program pages and coverage:
- **Referral as the engine.** RedotPay runs four programs:
  - user referral with LV1 to LV3 by count
  - a KOL program
  - an affiliate program (moving to Exclusive after 100 activations)
  - "Redot Angels" community advocates
  It pays activation bounties, ongoing spend commissions and a 10% second-level commission. Its X/Telegram presence is mostly referral and campaign pushes, amplified by a large ecosystem of third-party "promo code" pages.
  - **PiggyBank:** the lifetime referral share is the hook. Run a monthly leaderboard post plus an ambassador tier (P2). No multi-level commissions (reputational and regulatory risk).
- **Themed spend campaigns.** ether.fi runs named, time-boxed campaigns ("10 Days of Cashmas", "Ride & Dine", "Spend and Earn", "Share and Earn") with category boosts.
  - **PiggyBank:** run 1 named campaign a month on X and Telegram ("Oink Week: 2x points on food delivery"), with the points terms linked.
- **Launch-scale promos.** OKX launched its EU card with time-boxed "up to 20% cashback for 30 days". Crypto.com leans on tier perks (Spotify/Netflix rebates, lounges) in its creative.
  - **PiggyBank:** the perk to show is concierge savings with real before/after receipts.
- **Giveaways.** These are common across card brands (card or tier giveaways, points drops).
  - **PiggyBank:** max 1 a month. It needs official rules, no purchase necessary, a Canadian skill-testing question, and entry by follow + reply or Telegram poll, never "send crypto to enter" (the #1 scam pattern).
  - Announce winners via the official channel only.
- **What backfires.** Points programs whose terms change midstream (KAST points to KPUs) and opaque freezes (Bybit, KAST) dominate negative social chatter.
  - **PiggyBank:** the trust pillar gets a monthly "transparency drop" post, and rewards-terms changes are announced 30 days ahead on every channel.
- **Cadence (defaults; tuned by §7.5):**
  - X: 1 to 2 posts a day plus 1 thread a week.
  - Telegram channel: 3 to 5 posts a week, launches pinned, plus 1 AMA a month in the group.
  - IG/FB: 4 posts a week (3 Reels + 1 carousel).
  - Threads: mirror X, without the hashtags.
  - TikTok: 3 to 5 a week.

### 7.7 Data model additions

```
social_channels(id, platform[x|telegram_channel|telegram_group|instagram|facebook|threads|tiktok|reddit], handle, token_ref, status, quota_json, token_expires_at)
social_calendars(id, month, generated_at, rationale_md, status[draft|approved])
social_posts(id, calendar_id, pillar, format, scheduled_at, status[draft|review|changes|approved|scheduled|published|failed|missed|manual_task], created_by)
social_post_variants(id, post_id, channel_id, caption, hashtags[], media_ids[], alt_text, link_utm, disclaimer_keys[], lint_result_json, platform_post_id NULL, published_at, url)
social_approvals(id, variant_id, approver_id, decision, second_approval_required, text_hash, decided_at)
social_inbox(id, channel_id, platform_item_id, author, text, kind[mention|reply|comment|dm], auto_replied, assigned_to, status)
social_metrics(variant_id, date, impressions, engagements, clicks, follows, video_completion, signups_attributed, topups_attributed)
social_spend(channel_id, month, cost_cents)   -- X pay-per-use tracking
```

Done criteria also apply here (definition-of-done.md):
- Approval, failure and missed-slot events notify staff by bot and email.
- The queue UI has skeletons, empty states ("No posts waiting for approval") and error states with the next step ("X token expired: reconnect").
- An e2e test drives generate, approve, publish (to sandbox/test accounts) and the metrics pull.

---

## 8. Owner decisions (answered 2026-11-20; applied in R5)

- **Issuer:** the card supplier is **Blowfish** (blowfish.cards), also called Pufferfish. The adapter is named after it (`src/integrations/issuer/blowfish.ts`) with the fake Blowfish behind it. No public Blowfish API documentation was found, so the generic interface stands until they share theirs (`docs/product/ISSUER_REQUIREMENTS.md`). Copy never says "KYC required".
- **D1, identity checks:** none at all. No tiers or limits gated by identity checks; only the issuer's technical limits apply, and those are settings.
- **D2/D3, prices and rates:** approved as specced. Truffle $99 a year, Vault $799 once with 12 months, a physical replacement card $15 (setting). Earn 1x/2x/4x, 1 point = $0.005.
- **D4, foreign purchases:** the copy says "No FX fees." (setting `card_fx_copy`).
- **D5, cash-out:** points are never cashed out to crypto or a wallet. They are spent as card balance (statement credit, 1x) or on redemptions, each with its own value: concierge 1.25x, merch at its own rate (setting, 1x by default). All editable.
- **New, minimum redemption:** points stay locked until the balance reaches 2,000 ($10); the rewards page shows progress.
- **D6, disputes:** no provisional credit. Money comes back only if the dispute is won, and the dispute flow says so.
- **D7, Blowfish:** answered above (it is the issuer).
- **D8, referral:** earnings are paid into the referrer's card balance within 2 weeks of the referred person's settled spend (paid after the 7-day refund window). Each payout has its due date; Finance gets a to-do 2 days before an unpaid one is due. The existing partner program (commission on concierge orders) is unchanged.
- **D9/D10, social:** organic and paid both on (out of scope for R5).

- **Merch (2026-11-21):** a redemption request the team fulfils (no shop on this site). Confirmed.
- **Funding (2026-11-21):** Blowfish funding is the primary and default path, through the issuer adapter: a deposit address per person and coin (`depositAddress`), its rate (`depositRate`), its signed deposit webhook (`deposit.seen`), then our 4% fee, the rate-locked quote and the crediting in the database as before. BTCPay Server (BTC and Lightning), NOWPayments and OxaPay exist only as optional fallback adapters, switched off (`FUNDING_FALLBACKS` empty).
- **Chain screening (2026-11-21):** AMLBot (pay per check) on every inbound deposit before it is credited. Sanctioned, stolen or mixer funds are held and open a staff case under the account-action policy (3.12). When Blowfish screens deposits itself, AMLBot is a second layer: on by default, setting `card_screening_second_layer`; the worse verdict wins and a failed check leaves the deposit pending. A TRM Labs or Chainalysis adapter slot exists for later (`SCREENING_PROVIDER`).
- **Simulator (2026-11-21):** staging and dev only, never production (`src/lib/stage.ts`, pinned by a unit test).

Still open: Apple Pay and Google Pay wait for the issuer.

## Sources

- Crypto.com card terms and tiers: https://www.spendnode.io/crypto-cards/crypto-com/ · https://upgradedpoints.com/news/changes-to-crypto-com-visa-cards · https://cryptoslate.com/crypto-cards/crypto-com-card-review/
- Coinbase Card: https://www.spendnode.io/crypto-cards/coinbase-card/
- Gemini Credit Card: https://www.spendnode.io/crypto-cards/gemini-credit-card/ · https://www.nerdwallet.com/credit-cards/learn/crypto-com-credit-card
- Nexo Card: https://www.spendnode.io/crypto-cards/nexo-card/
- Bybit Card: https://coinbureau.com/review/bybit-card-review · https://www.bybit.com/en/help-center/article/Introduction-to-Bybit-Card-Rewards · https://www.coinspeaker.com/bybit-thredd-deal-frozen-funds/amp
- Binance card: https://www.spendnode.io/crypto-cards/binance-card/
- OKX Card: https://www.businesswire.com/news/home/20260128534008/en/OKX-Card-Launches-in-Europe-to-Remove-Friction-from-Everyday-Crypto-Payments-at-Retailers-Worldwide · https://www.okx.com/learn/okx-card-europe-explained
- Bitget Wallet Card: https://www.spendnode.io/crypto-cards/bitget-wallet-card/
- RedotPay: https://www.spendnode.io/crypto-cards/redotpay/ · https://coinbureau.com/review/redotpay-review · https://ca.trustpilot.com/review/redotpay.com?page=2
- KAST: https://www.spendnode.io/crypto-cards/kast/ · https://ca.trustpilot.com/review/www.kast.xyz · https://fintech.global/2026/05/06/kast-launches-stablecoin-cashback-for-card-users/
- ether.fi Cash: https://help.ether.fi/en/articles/262374-what-rewards-do-i-get-with-my-cash-card · https://stablecoininsider.org/etherfi-cash-card-review/ · https://etherfi.gitbook.io/etherfi/ether.fi-legal/ether.fi-cash-cashback-rewards-program-u.s.-and-international
- Gnosis Pay: https://www.spendnode.io/crypto-cards/gnosis-pay-card/ · https://coinlaw.io/gnosis-pay-confirms-consumer-card-breach.md · https://thedefiant.io/news/tradfi-and-fintech/gnosis-pay-sets-dec-20-card-shutdown-as-it-shifts-to-b2b · https://cryptobriefing.com/gnosis-pay-shutdown-consumer-cards-b2b/
- MetaMask Card: https://www.spendnode.io/crypto-cards/metamask-metal-card/ · https://www.spendnode.io/crypto-cards/metamask-virtual-card/
- Plutus: https://www.spendnode.io/crypto-cards/plutus-visa-card/
- Wirex: https://www.spendnode.io/crypto-cards/wirex-elite-card/
- SolCard and no-KYC cards: https://cryptoslate.com/crypto-cards/solcard-review/ · https://cryptoslate.com/crypto-cards/no-kyc-cards/ · https://thedefiant.io/news/defi/kyc-comes-for-crypto-cards-as-solcard-shuts-door-on-anonymous-visa-use
- Telegram card bots: https://cardik.duckdns.org/en/blog/telegram-crypto-card-bots-explained/
- Telegram platform: https://core.telegram.org/widgets/login · https://core.telegram.org/bots/webapps · https://core.telegram.org/bots/faq · https://core.telegram.org/bots/api#setwebhook
- X API pricing: https://bundle.social/blog/x-api-pricing-2026-costs-limits · https://opentermsarchive.org/en/memos/x-replaces-its-dollar200-entry-level-api-plan-with-a-pay-per-use-model/ · https://techcrunch.com/2025/10/21/x-is-testing-a-pay-per-use-pricing-model-for-its-api
- X paid crypto promotions (Mar 2026): https://cointelegraph.com/news/x-lifts-crypto-promo-ban-for-paid-partnerships · https://invezz.com/news/2026/03/02/x-reopens-platform-to-sponsored-crypto-posts-after-policy-update/
- Meta crypto ads: https://transparency.meta.com/policies/ad-standards/restricted-goods-services/cryptocurrency-products-and-services · https://cointelegraph.com/news/breaking-meta-expands-crypto-advertisement-eligibility-on-facebook
- Platform crypto ad rules overview: https://findclout.com/blog/crypto-advertising-restrictions-2026 · https://www.stackmatix.com/blog/reddit-advertising-policy
- TikTok Content Posting API: https://developers.tiktok.com/docs/en/content-sharing-guidelines · https://developers.tiktok.com/docs/en/content-posting-api-reference-direct-post
- Threads/Instagram publishing: https://bundle.social/blog/threads-posting-api · https://developers.facebook.com/docs/instagram-platform/content-publishing/ · https://developers.facebook.com/docs/instagram-platform/instagram-graph-api/reference/ig-user/content_publishing_limit
- Competitor social/referral programs: https://www.redotpay.com/blog/maximize-your-earnings-exploring-redotpays-four-reward-programs · https://etherfi.gitbook.io/etherfi/events/10-days-of-cashmas · https://etherfi.gitbook.io/etherfi/events/ride-and-dine
- Market overviews: https://www.quicknode.com/blog/top-10-crypto-credit-debit-cards-2026 · https://cryptoslate.com/crypto-cards/
