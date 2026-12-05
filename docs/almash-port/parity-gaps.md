# Parity gaps against CarmaCars (REQ-068)

Checked Dec 5 2026. Status: done, open, waiting.

| Gap | Status |
| --- | --- |
| Unanswered desk (chats, cardholder messages, new leads, longest wait first) | done, migration 0045, `/staff/unanswered` |
| Live now desk (visitors in the last 5 minutes, open chats) | done, `/staff/live-now` |
| Reports (30 days, one row a day) and KPIs, Admin only | done, `/admin/reports`, `/admin/kpis` |
| Staff list of their own bug reports | done, migration 0046, `/staff/bug-reports` (admin triage already existed) |
| Kit bug-report module (screenshot and log capture) | waiting: kit re-vendor |
| Kit chat, search, visitor map, sounds, what's new | waiting: kit 0.4.1 is not vendored yet (the vendored copy is 0.2.1) |
| Cardholder notifications page | not a gap: `/account/updates` and `/account/settings` exist |
| Axe accessibility check in CI (public and portal pages at 375 and 1440) | done, in the smoke screens step, now on every CI run; a Telegram button contrast failure it found is fixed |
| `db:types` script | not needed: PiggyBank has no generated types |
| Marketing mail off Resend-only (SES) | waiting: kit re-vendor |
| Store app and push | waiting: port thread |

The smoke step "the emailed link signs the cardholder in" fails only in the build sandbox, which blocks Cloudflare Turnstile (the test keys need to reach Cloudflare). It passes where the network is open (CI).
