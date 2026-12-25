# 0070: the cardholder account, faults fixed (REQ-078)

- A support case, and "Send it back" on a top-up, open for every tier; the reply time is the tier's own.
- A lost, stolen or damaged card always ends, also at the tier's card maximum and while an account is restricted (then without a new card).
- `app._safety_op(op)` names what works before a new version of the terms is accepted: freeze, lost card, "Not me", the 3DS answer, support. The web uses it in `_ch_live`; the bot can call the same function.
- No new card while an account is restricted or its cards are paused. A card that becomes ready then waits frozen. Declines say restricted or paused (`account_restricted`, `account_paused`); the issuer still hears `card_frozen`.
- Freezing or waking several cards sends one notice (`cards_status`). Notices say who did it.
- Decline help names steps that exist; `fraud_ok` and `threeds` work on the web too.
- Payment date filters use Toronto days.
- Each points redemption is at least the minimum (`card_points_min_redeem`). A concierge order from the balance uses only the points it needs, makes the invoice and the partner commission, and is refused when a transfer was already seen or the quote is not in a dollar coin.
- Account deletion needs the typed word and can be cancelled.
- Leaderboard prizes: `card_leaderboard_prizes_usd` (places in order, in dollars). Once a month the list is prepared, an Admin approves each prize (Cards, Leaderboard), the next tick pays it from the referrals account. The words cardholders read are made from the setting. The default pays the worth of the earlier promise ($799, then $250 four times).
- Backward compatible: the previous image runs on this schema.
- Test: db/tests/70_account_fixes.sql. Schema marker 0070.

## For staff
- Admins get one to-do a month to approve the leaderboard prizes. A prize shows a warning when friends share a device or card with the winner.
