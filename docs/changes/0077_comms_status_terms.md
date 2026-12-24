# 0077: notices, status checks, transparency, terms and staff alerts (REQ-083)

- **Status.** Every part of the status page has a real check: card payments, each top-up network, the bot, the website, concierge, the issuer and email. A part without a check in the last 20 minutes shows "Not checked yet", never "Working". Uptime is counted by day. An incident goes to the Telegram channel when TELEGRAM_CHANNEL_ID is set and works, and by email to people who asked (`pb.status_sub`: confirmed by a button, stopped by a link).
- **Transparency.** `pb.attestation` holds the monthly balance statement with its document and fingerprint. The page also shows six months of account actions with answer and decision times, and an incident log of 12 months.
- **Terms.** A setting or tier change that is worse for cardholders waits `terms_notice_days` (60), is announced to everyone, then starts by itself. Every change keeps its old and new value. `app.terms_public()` feeds the legal pages.
- **Notices.** Licence invoices (issued, due, overdue, paid), applicant results, tier receipt and renewal, monthly statement, new sign-in, referral payout, friend joined, terms change.
- **Staff alerts by role.** `pb.staff_alert_rule` (event, role, channel, on or off, quiet hours) is read by the email, push and Telegram senders.

Patched functions: job_licence_invoices, _licence_seen, _job_application_set, _tier_buy_from_balance, notify_digest_due, _incident, _incident_update, status_probe, staff_mail_due, _push, _staff_alert, _staff_phone, _staff_phone_notice, reminders_due, _setting_set, _terms_tier. Re-created: status_public, transparency_public.

Test: db/tests/77_comms_status_terms.sql, src/server/status-checks (telegram tests), tests/lint/smoke.mjs.

## For staff
- Admin has two new pages: **Transparency** (publish a month, see changes of terms ahead) and **Staff alerts** (who hears about what, and quiet hours).
