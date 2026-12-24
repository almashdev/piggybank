# 0065: money safety (REQ-075)

What arrives is always credited or on a to-do list, and nothing is credited, earned or taken twice. In brackets: the findings of the December reviews.

- Top-ups are kept per output of a transfer, so one transaction can pay two people, or one person twice [H1]. An unknown address, an unclear repeat or a changed amount is a to-do.
- A top-up made for a tier is credited first and the tier is bought after it; when that fails the money stays on the balance and the person and the team are told [H2, B2]. New notice `fund_tier_missed`.
- The locked rate covers the quoted amount plus 1%; the rest gets the rate of the moment [M2]. "Credit it" needs a rate of the last 5 minutes and asks again when it fell further [M3]. Without a rate the top-up waits and is tried every minute (job `topups_waiting`).
- The worst screening verdict counts until the credit; a worse one after it opens a case and freezes the cards [H7].
- NOWPayments deposits go by the payment id and are credited at "finished" only; stopped payments with money in them are to-dos [M11].
- A payment settled in parts, over its hold, or after a decline is charged in full, each settlement once. What is left of a hold is released by the issuer, by its last settlement, or after `card_hold_days` (7); a payment that never settles after `card_auth_days` (30) [H3].
- Points count what settled, not what was held [H4, B22].
- Refunds and won disputes together never pass what was paid; a reversed win goes back [M4, S3].
- Referral pay for a refunded purchase is owed and taken from the next referral pay, never from the card balance [M5].
- "Balance returned" sets the money aside at the decision; above `card_two_person_usd` a second Admin approves first (approval kind `case_return`) [H6].
- Tiers: a lower or equal tier cannot be bought, paid time starts at the purchase, a tier change sends limits and design of every live card to the issuer [L5, B7, B23].
- A preview is refused where the action has none [L4]; a person's money actions run one at a time [S4]; a single-use card takes one payment [L6]; a payment without a US dollar amount is declined [L8].
- Webhooks: a correction may be below zero [S2]; bodies are cut off at 64 KB (256 KB for issuer events) while they are read [S5].
- Concierge and licence transfers carry their time: an older one, or one with no time, is unmatched and a to-do [November finding 10].
- Backward compatible with the image before it, except `app.pay_match` and `app._fund_credit`, whose arguments changed: the old image calls `pay_match` without a time, so transfers wait as to-dos until the new image runs.
- Tests: db/tests/65_money.sql (with 1,500 random events in any order), funding, issuer and body unit tests, smoke. Schema marker 0065.

## For staff
- New to-dos say what to check when the issuer or a processor reports something that does not fit.
- Sending back a larger balance needs a second Admin, under **Second Admin** on the Cards page.
