# 0090: rules for money that a person or the issuer decides (REQ-050, REQ-075, REQ-080)

- **Corrections.** The approval that belongs to a correction is set by the database only. A correction posts once: the approval and the correction share one key, and so do its ledger entry and its issuer command.
- **24-hour limit of one Admin.** Each amount counts once. Leaderboard prizes count too.
- **Leaderboard prizes.** A new approval kind, `prize`. A prize above the limit waits for a second Admin, with the person, the balance before and after, and any check on the friends. The prize amounts are a money setting, so changing them needs a second Admin. Shown on the Admin approvals page and in the app.
- **Issuer balance.** A concierge refund, a tier bought from the balance, a physical card fee, its refund and a returned issuer fee each send the issuer the same change as our ledger.
- **Points on a concierge order** are zero or more.
- **Deposits.** `pb.fund_deposit.issuer_screening` keeps the worst answer the issuer gave. Every later look starts from it. A word we do not know counts as "a person looks at it".

Patched: `_adm_card_adjust`, `_two_person_sum`, `_adm_card_approval_decide`, `_adm_card_prizes`, `fund_deposit_seen`, `fund_waiting`, `_adm_card_shipment_set`, `_cg_refund_apply`, `_iev_apply`, `_op_concierge_pay`, `_op_physical_order`, `_tier_buy_from_balance`. Rewritten: `_adjust_apply`, `_adm_card_prize_decide`. New: `_prize_set`.

Backward compatible: one nullable column, one new approval kind, new keys in Admin reads.

Test: db/tests/90_money_rules.sql, src/integrations/issuer/issuer.test.ts, src/features/card/format.test.ts, tests/lint/smoke.mjs.
