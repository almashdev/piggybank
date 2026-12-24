# 0026: card platform core

Migration `db/migrations/0026_card_core.sql`, DB test `db/tests/26_card.sql`. New code: no reference platform row covers a card program (CARD_SPEC 3.1 to 3.4, 5).

| Part | What changed |
|---|---|
| Settings | Funding fee 4%, 15-minute rate lock, PIN threshold $500, two-person threshold $250, point value 0.5 cents, unlock 7 days, minimum 2,000 points, concierge 1.25x, merch 1x, referral pay and due days, reveal and PIN limits, "No FX fees." (owner decisions D2 to D8) |
| Tiers | `pb.card_tier` versioned (Piglet, Truffle $99/yr, Vault $799 once with 12 months), `pb.vault_unit` 001 to 100, `pb.tier_change` |
| Cardholders | Telegram-first (email optional), tier, PIN hash (bcrypt), pause, low-balance alert, referral code and referrer, points hold |
| Cards | `pb.card` with controls; only the issuer's reference, last four and expiry month and year |
| Money | `pb.money_account`, `pb.money_txn`, `pb.money_entry`: double entry in USD cents, balanced at commit, append only, kept balances; `app._post` idempotent by key. Separate from the books (0021): per person, real time, no month close |
| Issuer | `pb.issuer_cmd` outbox and `pb.issuer_event` inbox, both checked by `_card_safe`; `card_auth_decide` (JIT rules), `issuer_events_process` (in order, waits for out-of-order events) |
| Points | `pb.points_lot` (legal state changes only, fixed once settled), `pb.points_move` (append only), exclusions by MCC, proportional clawback |
| Notices | 23 card notice kinds, topics transactions, funding, rewards, cases; `app._cev` writes the portal update, push, bot message (with single-use buttons) and the email row |
