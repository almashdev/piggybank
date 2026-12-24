# 0065: an agent for every staff role (REQ-050)

- Support, admin and super_admin each get one agent. The tools, the shared rules and a brief for each live in docs/agents; `agents-sql.mjs` turns them into the seed at the end of the migration, and `scripts/check.sh` fails when the two differ.
- Every agent starts off. An Admin switches it on after its key is made on the server and it passed the academy of its role.
- An agent has a staff account and works through `app.door` like a person of its role, but only with its listed tools. Every write is previewed first. The admin and super_admin agents can never confirm one.
- Door access without weaker sign-in: the door needs a live session that passed the second step, and that rule did not change. `app._agent_door` makes a session row for the agent's account, uses it for one call and revokes it in the same transaction, so nobody else can ever see it alive. No cookie is signed for it. Triggers refuse any other session, second step, Telegram link, role or password for such an account, and its password matches nothing.
- What waits (`app._agent_work`): support gets unanswered Telegram chats, website chats, cardholder messages, contact forms, new reviews and cases that are nearly due; admin gets social messages, website faults and a daily round of late work; super_admin gets the owner's round. Test people are left out.
- Lost money, a blocked card or fraud: the database refuses the agent's answer and a person gets an urgent To do. A handed-back conversation keeps one To do, and the person's answer closes it.
- Agents get no mail, no assignments and no place in the Team list, the agreements list or the academy progress.
- The Agents page is in both portals and in the app. `POST /api/agent` is the runner's address: a Bearer key, no cookie.
- Backward compatible: new tables and functions, and nine functions that now leave agent accounts out. The previous image runs on this schema.
- Test: db/tests/65_role_agents.sql, src/features/agents/after.test.ts, the agents block of the smoke test. Schema marker 0066 (`0066_learn_content.sql` carries the guides).
- Before the support agent is switched on: the FAQ, the How it works steps, the bot welcome text and the cardholder guide say that a person answers. That wording must change first (owner's decision), because it would no longer be true.

## For staff
- **Agents** in the menu shows the agent of your role, what it gave back and what it suggests.
- A To do that starts with **AG-** is work an agent gave to a person. **Urgent** ones come first.
