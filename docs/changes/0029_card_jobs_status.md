# 0029: jobs, status, transparency and the team side

Migration `db/migrations/0029_card_jobs_status.sql`, DB test `db/tests/26_card.sql`. New code (CARD_SPEC 3.10, 3.11, 4.6, 5.1).

| Part | What changed |
|---|---|
| Tick | `card_tick`: quotes expire, points unlock and expire (with 30 and 7 day warnings), pauses end, case deadlines alert, referral payouts, the nightly tier review |
| Status | Components, checks, incidents (three failed checks open one; three good ones close it; a 3-sigma drop in approvals opens one), `status_public` |
| Transparency | `transparency_public`: fees, custody, wallets, account actions, disputes, support times hit, the latest reconciliation, rewards terms changes (written by triggers) |
| Reconciliation | `card_reconcile`: kept balances against entries, and per cardholder against a prefunded issuer |
| Two people | `pb.card_approval` for balance corrections above $250, releasing a held deposit, tier rule changes |
| Door | 27 staff and Admin entries for cards, cases, disputes, incidents, tiers, rules, referrals, redemptions, the simulator |
