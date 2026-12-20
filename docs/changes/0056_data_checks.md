# 0056: data checks and the notification matrix (REQ-029, REQ-035)

Kit 0.42.0 data checks, wired for PiggyBank.

- Registry `app.data_check`, one `app.dc_<key>(uuid)` function per check. Cardholder: `cardholder_terms` (must fix: the current terms are not accepted), `cardholder_shipping` (must fix: a physical card is ordered with no sealed address), `cardholder_pin` (warning: a card and no PIN), `cardholder_email` (warning: Telegram only, so no receipts by email). Partner business: `business_tax_region` and `business_origins` (warnings).
- A non-KYC brand holds no name, phone or readable street address, so there is no name, phone or region check. The shipping address is sealed, so only its presence is checked.
- Staff: `/staff/data-checks` (web and app) lists every open issue with Remind me later, It is correct (with the reason, setting `data_check_later_hours` for later) and a reminder. The cardholder page shows the kit pop-up (web) and the same block (app).
- The reminder is one notice kind, `data_check`, sent through `app._cev`: a portal update, push, the bot and email, at most once a day per record. A business's reminder goes to each of its business admins.
- The person: the account home shows their own issues and those of each business they run (web pop-up, app notes); the business page shows the business's issues. New holder op `data_checks` (read, web).
- Door routes: `staff_read:data_checks`, `staff_do:data_check_answer`, `staff_do:data_check_remind`. The kit functions are not server-callable; `app._grant_server` now skips `dc_` and `data_` names.
- Tests: `db/tests/45_data_checks.sql`, `db/tests/46_notification_matrix.sql` (every catalogued email has a recipient and a channel; every notice the database sends has its notice kind and its email; every cardholder email has its portal update, sign-in mail pinned).

New code: the kit data-checks module is new; nothing in the inventory covers it.
