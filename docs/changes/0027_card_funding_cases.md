# 0027: funding and the account-action policy

Migration `db/migrations/0027_card_funding_cases.sql`, DB test `db/tests/26_card.sql`. New code (CARD_SPEC 3.7, 3.12).

| Part | What changed |
|---|---|
| Cases | `pb.card_case` and messages: reason category, what is restricted, what we need, first reply due (24 h or the tier's), decision due (5 business days), outcome, balance return |
| Funding | Assets per network (memo coins not offered), a deposit address per person and asset, quotes (target or send mode, fee on its own line), deposits through detected, confirming, held, needs a choice, dust, credited; a flagged deposit is held and opens a case, never taken; test deposits refused outside test mode |
