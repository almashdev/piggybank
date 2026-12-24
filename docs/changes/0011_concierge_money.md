# 0011 concierge money

Release: R3 (the rows left over).

What: tax rules by region (added on top or included in the price), promo codes (percent off, use count, expiry, per business or for all), customer invoices (numbered, issued the moment an order turns paid), referral partners (a link, attribution of visitors, leads and new accounts, a commission ledger, a private read-only partner page), and reviews (only for a paid order of the person writing; moderated; words and stars can never be changed; a trigger refuses any other row, so none can be seeded).

Ported from: the reference platform 0112, 0175, 0161, 0067, 1108, 0164, 0543, 0146, 2002 in shape. Amounts in the token of the quote and the review trigger are new.

Changed in place: `app.biz_quote` (replaced: discount and tax in the total), `app._cg_json`, `app.pay_seen` (with patch_fn: invoice and commission on paid).

No rate ships in the file: tax rules, codes and partner rates are rows an Admin enters.

Settings: referrals_on, referral_cookie_days, reviews_on, review_ask_days.

Tests: db/tests/11_concierge_money.sql, section 4e of tests/lint/smoke.mjs.

Undo: a new migration; this file is never edited once it is on main.
