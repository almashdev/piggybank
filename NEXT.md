# Next

- **Security audit (Opus) is pending.** Audit this build against `docs/almash-port/security-checklist-reel.md` (20 points), fix each with a test or document why it does not apply. Never Fable. Known starting points: the mobile API bearer (HMAC-signed session id, `src/server/mobile.ts`), the hub route (`/internal/v1/summary`), the ledger shims (`db/migrations/0021_ledger.sql`), unicode normalisation of emails at sign-in (point 20), the trusted-proxy IP header (point 11).
- Read the CI result of the draft pull request `almash-rebuild` to `main` and fix what fails; then update `docs/handoff/GO_LIVE.md` (Check status).
- Social content calendar (port item 11): monthly plan per channel, staff approval queue, nothing posts unapproved. Not started.
- Hiring extras (item 6): referral-prefilled application, academy nudges, locked WhatsApp group links, suspension emails. Only when PiggyBank hires.
- Phone alerts: send to the tokens in `pb.native_push` through APNs and FCM once the keys exist (OWNER_STEPS 22).
- Playwright layout shots at 320, 375, 768, 1280 and 1440 for the new screens (Accounting, My notifications, Staff agreement, Settings notifications) in CI.
