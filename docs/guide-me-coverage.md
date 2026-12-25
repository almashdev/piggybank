# Guide me coverage

Guide me (kit `guide-me`, migration `0039_guide_me.sql`) is in the staff side menu for every role and on the cardholder home. Step files are `src/features/guide-me/flows/*.json`; `src/features/guide-me/flows.test.ts` checks each one with the kit's `checkFlows` (every `data-guide` name it points at is on a live screen). Runs are kept per person (`app.guide_me_run`); an Admin reads completions and drop-off with `app.guide_me_report`.

| Who | Workflow | Step file |
|---|---|---|
| Admin, Super admin, Support | Answer a card case | `pb-answer-case.json` |
| Admin, Super admin, Support | Answer the next person | `pb-inbox-reply.json` |
| Admin, Super admin, Support | Claim a hot lead | `pb-claim-lead.json` |
| Admin, Super admin, Support | Move a dispute along | `pb-dispute-update.json` |
| Admin, Super admin | Change a setting | `pb-change-setting.json` |
| Admin, Super admin | Approve the posts of a week | `pb-approve-week.json` |
| Every staff role | Report a bug | `pb-report-bug.json` |
| Cardholder | Top up your card | `pb-holder-topup.json` |

Not covered yet: card shipments and the concierge desk for staff; cards, security and referrals for cardholders; they need their `data-guide` anchors next.
