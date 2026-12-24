# 0077: deleting an account for real (REQ-083)

- A cardholder types DELETE on /account/delete (or in the app). The account is erased `account_delete_hold_days` (30) days later and can be stopped until then. An administrator who closes an account starts the same period, and can stop it.
- On the day the database checks what is in the way: a balance, a pending payment, a top-up on its way, an open dispute or case, a legal hold, a points order. Then a person gets a to-do and nothing is erased. Otherwise the sessions and cards end.
- The job (every 5 minutes) waits for the issuer to end the cards, sends the last email, deletes the stored files, then `app.deletion_erase` removes everything personal. Money entries, points, card payments, top-ups and invoices stay and point at a row that holds no name. A check constraint keeps that row empty.
- The audit log no longer records personal values (nor PIN hashes): it names the fields that changed.
- Fixed on the way: `_case_open` never read the tier, so opening a support case or asking for a small deposit back failed, and a higher tier never got its shorter reply time. The cardholder list shows the Telegram name when there is no email.

Known limit: audit rows written before this migration are append only and keep what they held.

A new table with a `cardholder_id` column must be added to `app.deletion_erase`, or to the list of records that stay in db/tests/77_account_deletion.sql: the test fails until it is sorted.

Patched functions: _audit_row, ch_delete_request, ch_session, _cardholder_close, _cardholder_get, _cardholders, _case_open.

Test: db/tests/77_account_deletion.sql (scans every table for the person), tests/lint/smoke.mjs.

## For staff
- A deletion now runs by itself. You only get a to-do when money or a case is in the way.
- An administrator can stop a deletion from the cardholder page.
