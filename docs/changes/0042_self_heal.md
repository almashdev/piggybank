# 0042 Site errors, self-healing and the Admin's quiet inbox

platform REQ-049, REQ-056, REQ-046; source REQ-001 (release 50). Ported from the reference platform `4701_r50_site_errors`, `4800_r50_self_heal`, `5051_r50_admin_email_quiet`, `5052_r50_crash_todo_groups` and `5063_r50_admin_now_cap` through the kit 0.2.1 templates `sql/site-errors.sql.tmpl`, `sql/self-heal.sql.tmpl` and `sql/admin-email-quiet.sql.tmpl`, the way the other brands did it. The guides content is migration 0044 (0043 is the staff one-tap new terms).

## What it does

- **Site errors.** The server's request errors (`src/instrumentation.ts` `onRequestError`, kit `serverErrorRow`) and real browser crashes (the beacon kind `client_error` in `src/app/api/track/route.ts`, sent by `StaleBuildListener` only when no reload fixes it, kept only when kit `clientErrorKind` says crash) go to `app.site_error_log`. Kept 30 days, 300 an hour at most. One quiet `pb.todo` per error signature (no email, no alert); it closes by itself 24 hours after the last report (`crash_sweep` job, hourly).
- **Masking and limits.** The kit `serverErrorRow` does not mask, so `onRequestError`, the beacon route and `app._site_error_mask` each take email addresses and phone numbers out of the message. The path must be a site path of at most 300 characters (a web address, a space or a longer path is skipped), and one address may log 10 errors an hour (`app._rate` on the salted address hash).
- **Self-healing.** The in-process minute tick (`TICK=on`, `src/instrumentation.ts` and `/api/tick`) reports each job's result (`app.heal_tick_report`), runs again once the jobs a fix asked for, then runs the engine (`app.job_heal`). Fixes (database actions only): run a failed job again, send failed emails again, clear expired limits, repair id counters, wait and check again. What no fix clears is escalated once: an urgent Admin alert (`app._alert`), one To do and one bug report. A fix that fails 4 times in a row switches itself off.
- **Money is never fixed.** `app._heal_is_money` matches card, issuer, top-up, wallet, crypto, funding, ledger, payout, refund, payment, concierge, licence and related names; `app._heal_run_action` refuses such an incident and a money job by name, and the engine escalates it at once. Tested in `db/tests/39_self_heal.sql`.
- **Admin > Self-healing** (`/admin/self-healing`, Admins only) and the real errors of the last 3 days under it. All reads and changes go through the door (`self_healing`, `site_errors`, `heal_resolve`, `heal_save_fix`, `heal_toggle`).
- **The Admin's quiet inbox.** A trigger on `pb.notification_outbox` (by `code`) holds each staff email to an Admin as `suppressed` (`last_error` `admin digest` or `admin off`) unless its kind is set to at once (seeded: site stuck, job failed, daily team summary, monthly books; at most 3 an hour). Held mail is one line in the daily `admin_digest` email at 07:00 Toronto (job `admin_digest`, every 15 minutes, in the PiggyBank email theme). Each Admin chooses at once, daily or off per kind under Settings, Emails to you. Mail to cardholders, partners and other staff is untouched; security, legal and pay kinds always go at once.

## Changed for PiggyBank

- New tables are in schema `pb`, the functions in schema `app`; every table has row-level security and no grant to any role (the server holds no table privilege). The kit's `grant select ... to service_role` is not kept.
- To do is `pb.todo`, alert is `app._alert`, audit is `app._audit_write` (hash chain), staff is `pb.staff` (`status = 'active'`, Admin `role in ('super_admin', 'admin')`), the outbox is `pb.notification_outbox` with `code`.
- Only the functions the server calls are public: `site_error_log`, `crash_todos_sweep`, `heal_tick_report`, `job_heal`, `admin_digests`, `admin_digest_done`. They are on the pinned list in `db/tests/02_security.sql`. Everything else starts with an underscore (the door's handlers take `(p_staff uuid, p jsonb)`).
- Not taken: the kit's server actions (restart, rollback, certificates, disk) and the heal agent role, because PiggyBank runs on its own server with no heal agent; the Search Console signal (this build has no URL inspection table); the sso token purge.
- No `db:types` script: this repo has no generated database types.

## Tests

`db/tests/39_self_heal.sql` (site errors, masking, path and rate limits, the money refusal, the engine, the Admin gate and the digest), the kit's `heal`, `client-error` and `email` unit tests, `emails/check.mjs` (admin_digest renders in the PiggyBank theme), `npm run learn:check`.
