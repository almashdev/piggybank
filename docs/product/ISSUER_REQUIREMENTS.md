# What PiggyBank needs from the card issuer (Blowfish)

Generated from `src/integrations/issuer/adapter.ts`. When these calls and events exist in the Blowfish sandbox, `src/integrations/issuer/conformance.ts` runs against it and must pass before go-live. No public Blowfish (Pufferfish) API documentation was found on 2026-11-21, so this follows our generic interface; we will map it to theirs once they share it.

## Calls (server to server, idempotency key on every write)
| Call | Purpose |
|---|---|
| Create cardholder | One per PiggyBank account, keyed by our id. No identity documents. |
| Issue card | Virtual, physical (shipping address), single-use; design; limits per payment, day and month. Returns the card id, last four digits and expiry month and year, never the number. |
| Get card, freeze, unfreeze, end, replace | Status changes take effect at once. |
| Set limits, set controls | Online, in store, contactless, ATM, foreign; blocked MCCs; blocked merchant ids. |
| Secure display session | A short-lived URL (or encrypted token) for the issuer-hosted card details view; ttl 60 seconds; the number never reaches PiggyBank. Please allow framing by https://piggybank.cards. |
| Credit, debit, balance, program balance | Prefunded model only, for top-ups and reconciliation. |
| List transactions | Since a time, by cardholder, paged: the hourly backfill if a webhook is lost. |
| Create dispute, get dispute | If you offer a disputes API. |
| Respond to a 3DS challenge | Out-of-band approval in our bot. |

## Real-time authorization (JIT), if you support it
`POST https://piggybank.cards/api/issuer/authorize`, signed like a webhook, body `{authId, cardId, amount, currency, merchant {name, id}, mcc, channel, country}`; we answer `{approve, declineCode?, holdId?}` in well under 300 ms. Any error on our side answers a decline.

## Webhooks
`POST https://piggybank.cards/api/webhooks/issuer`, header `x-pb-issuer-signature: t=<unix>,v1=<hex HMAC-SHA256 of "t.body">`, 5-minute tolerance, retried until a 200, each with a unique event id. Events: authorization approved, declined (with a normalised reason), reversed; transaction cleared, refund; chargeback opened, representment, won, lost; card status changed, shipped, delivered, activated; 3DS challenge; balance adjusted; fee charged. Amounts are integer USD cents. No field may carry a card number, security code or PIN: we refuse any payload that contains one.

## Limits
Only your technical limits apply (owner decision D1: no identity checks, no limits that depend on them). Please confirm per-card and per-program technical limits; they are settings on our side.

## Crypto funding at the issuer (our default path)

Please confirm, with the API calls and the webhook:
- A deposit address per cardholder and per coin and network (USDT, USDC, BTC, ETH, SOL, TRX, TON at least), stable over time.
- The rate you credit at, readable before the deposit (we show a rate-locked quote with our 4% fee on its own line).
- A signed webhook per inbound deposit with the cardholder id, coin and network, address, transaction hash, amount, confirmations and the sending address.
- Whether you screen inbound deposits on chain yourselves (sanctions, stolen funds, mixers), and the verdict field in the webhook. We also run our own check.
- Whether credited deposits land in the cardholder's balance at your side (prefunded) or are reported to us to credit (JIT).

