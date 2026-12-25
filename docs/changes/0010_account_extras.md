# 0010 account extras

Release: R2 (the rows left over).

What: an optional cardholder password (scrypt, lockout, the email link always works), change of email by a link to the new address (the card stays on the account by the issuer reference), sign-in through the Telegram bot (connect first, then a one-time bot link plus a 6-digit code only the starting browser shows), read-only "view as" for Admins (the database switches the session's transaction to read only; card data is never loaded), and the reminders engine (a quote about to run out, a request a business has not answered, a support message that waited, the daily team summary; each once).

Ported from: the reference platform 0036, 0721, 0742, 0091, 0325, 2425, 2590 and `s/view-as.ts` in shape. The Telegram sign-in through this brand's own bot and the read-only transaction are new: no row covers them.

Changed in place (with patch_fn): `app._ch`, `app.ch_session`, `app.ch_snapshot_get`, `app.job_purge`.

Settings: account_password_on, telegram_login_on, view_as_minutes, reminders_on, remind_quote_minutes, remind_business_hours, remind_support_hours, digest_on, digest_hour_utc.

Tests: db/tests/10_account_extras.sql, section 4d and the view-as and reminders checks of tests/lint/smoke.mjs.

Undo: a new migration; this file is never edited once it is on main.
