# 0028: what a cardholder does

Migration `db/migrations/0028_card_ops.sql`, DB test `db/tests/26_card.sql`. New code (CARD_SPEC 3.1 to 3.9, 3.13).

| Part | What changed |
|---|---|
| Registry | `app.holder_op`: every operation, its surface (web, bot) and whether it moves money; `ch_get`/`ch_do` (web session), `bot_get`/`bot_do`/`bot_prepare`/`bot_callback` (Telegram user), `ch_confirm_get`/`ch_confirm_run` (the bot's one-time PIN link) |
| PIN | Checked in the database, web only; 3 wrong tries lock it 15 minutes and alert; the bot never takes a PIN (PB401 becomes a one-time web link) |
| Controls | Freeze (no PIN), unfreeze (PIN), limits (PIN to raise), channels, MCC presets, merchant blocks, new and single-use cards, type-to-confirm ending, lost card, holiday pause, recovery codes, sessions, the card details view (rate limited) |
| Rewards | Statement credit with a 10-minute undo, merch requests, concierge payment with points at 1.25x; never cashed out (D5) |
| Tiers | Upgrades at once, quarterly downgrade review with 30 days' notice, paid terms kept, points never touched |
| Referral | Earnings in money (the referrer's tier share of each settled purchase after $100 of spend), paid after 7 days, due within 14, Finance alerted 2 days before (D8) |
| Disputes | Free, one open per payment, "not me" freezes the card, no provisional credit (D6), status from chargeback events |
