# Parity gaps against CarmaCars (REQ-068)

Checked Dec 5 2026. Status: done, open, waiting.

| Gap | Status |
| --- | --- |
| Unanswered desk (chats, cardholder messages, new leads, longest wait first) | done, migration 0045, `/staff/unanswered` |
| Live now desk (visitors in the last 5 minutes, open chats) | done, `/staff/live-now` |
| Reports (30 days, one row a day) and KPIs, Admin only | done, `/admin/reports`, `/admin/kpis` |
| Bug report triage desk and kit bug-report module | open: needs the kit re-vendor |
| Kit chat, search, visitor map, sounds, what's new | waiting: kit 0.4.1 is not vendored yet (the vendored copy is 0.2.1) |
| Cardholder notifications page and account guide | open |
| Axe e2e step in CI, `db:types` script | open |
| Marketing mail off Resend-only (SES) | waiting: kit re-vendor |
| Store app and push | waiting: port thread |

Known failing check on main and on this branch alike: smoke "the emailed link signs the cardholder in" (the sign-in link is not in the outbox in this environment).
