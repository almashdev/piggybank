# 0013 email routing

Release: R3 (kit 0.1.2).

What: email is routed by category. Marketing goes through Resend only and is held without its key; every other category goes through SES only (the Resend fallback for transactional mail is gone). The outbox takes the kit's categories, refuses a marketing row without an unsubscribe link or one recorded as sent by SES, a trigger suppresses queued mail to an address that may not get it, and an unsubscribe, bounce or complaint stops mail already queued.

Ported from: the kit's upgrade-email-routing.sql.tmpl, adapted to this database (tables in schema pb; the template's `template` column is this table's `code`).

Changed in place (with patch_fn): `app.email_queue`, `app.email_suppress`.

Tests: the email routing suite at the end of db/tests/12_engage.sql; the campaign check in the smoke run.

Undo: a new migration; this file is never edited once it is on main.
