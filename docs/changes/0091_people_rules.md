# 0091: rules for agents, sign-in and erasure (REQ-075, REQ-080, REQ-084)

- **Role agents.** In an inbox item an agent opens and answers only the person in that conversation. In any other item it does not answer one person after it read about another. A search in an inbox item returns that person only. This holds for every agent role. The Growth agent has no tool that opens a person.
- **Team sign-in.** Wrong passwords count per account and address (`signin_wrong_per_address`, 5) and, higher, per account (`signin_wrong_per_account`, 40), both over 15 minutes. The account limit does not hold at an address where the person passed the second step in the last 30 days. The person is told by email and Telegram; Admins get an alert when the account limit is reached.
- **Erasure.** An account waits for deletion until the team has decided every open money approval on it. Then approvals, memos of corrections, their To-dos and the person's rate-limit keys are cleared, and so are queued phone alerts, push notices and team emails that link to the person's conversation. Amounts and dates stay in the books. The audit log keeps who decided and when, without the words.

Known limit: audit rows written before this migration stay as they were, because the log is a chain and is never edited.

Patched: `_agent_call`, `signin_finish`, `_delete_blockers`, `_audit_row`, `_adm_card_approvals`, `deletion_erase`. Rewritten: `_money_frozen`. New: `_agent_about`, `_agent_with`, `_agent_refusal`, `_agent_found`, `_staff_tell`, `_approval_holder`.

Backward compatible: two new settings and one index.

Test: db/tests/91_people_rules.sql, db/tests/80_account_deletion.sql, db/tests/66_role_agents.sql.
- **Shared phones.** When another person signs in on a phone or browser, or the person signs out, the alerts that still wait for the person who left are deleted. Old alerts are cleared by the time they were due.
