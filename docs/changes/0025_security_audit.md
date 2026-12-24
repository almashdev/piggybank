# 0025: security audit

Migration `db/migrations/0025_security_audit.sql`, DB test `db/tests/25_security_audit.sql`, code test `src/server/security-audit.test.ts`. New code: no reference platform row covers it. Details: `docs/security/audit-2026-11.md`.

| Part | What changed |
|---|---|
| Email | `app._email_norm` (NFKC, trim, lower case, ASCII only, 254 at most) and an `email_guard` trigger on cardholders, email changes, staff, leads and applications; every sign-in and capture lookup reads the address the same way |
| Referrals | `ref_attach('account')` ties only an account made and signed in within the last 30 minutes; the server calls it after the sign-in link is opened |
| Test payments | `fake_pay` and `biz_licence_fake_pay` refuse accounts that are not test accounts |
| Card copy | `_card_safe` refuses any 13 to 19 digit run and more field names; `card_snapshot_masked` check on the table |
| Server | Payment watcher by route (`pay_routes`, `pay_match`); bot check on the cardholder sign-in forms; SES notice age; Caddy trusts only `CF-Connecting-IP` and writes `X-Forwarded-Host` |
