# 0093: what the phone shows outside the app (REQ-120)

- **Tables** (kit template `glance`): `app.glance_phone`, `app.glance_card`, `app.glance_send`: the phones that show a widget or a card, the cards they had, and what was sent. No role has a table privilege.
- **Whose phone it is.** `glance_open` and `glance_card_of` take the session id the server read from the signed token. The name of the owner is that sign-in, never the body. They follow the same rules as the portals (ended, quiet too long, suspended, second step) and do not count as the person using the site.
- **What it may say.** `glance_facts` gives counts, states and times only. No name, amount, coin, network, address or merchant. Growth gets its own posts and nothing about a cardholder.
- **A top-up on the Lock Screen.** `pb.fund_deposit.status_at` keeps when the state last changed. A change of state, confirmations or screening makes the minute tick look at the person's phones at once.
- **Privacy.** A sign-in that ends or is erased takes its phone with it. A phone with a card on the screen is kept for one more minute so that the card can be ended. The daily purge forgets phones of sign-ins that ran out.
- **Guides.** The new words on the widget, the Lock Screen card and the icon menu for cardholders, the team and Growth.

Patched: `job_purge`. New triggers: `fund_status_at`, `glance_topup` on `pb.fund_deposit`; `glance_ended` on `pb.cardholder_session` and `pb.session`.

Backward compatible: one new column with a default, new tables and functions.

Test: db/tests/93_glance.sql, src/server/glance-view.test.ts, apps/piggybank-native/src/glance.test.ts, tests/lint/smoke.mjs.
