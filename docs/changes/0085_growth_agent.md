# 0085: the Growth agent (REQ-050)

- Every staff role has an agent, so the growth role gets one: brief `docs/agents/growth.md`, tools in `docs/agents/agents.json`. It is switched off like the others.
- It reads the growth desk, the social posts, the search words and the site facts. It prepares jobs, links, community posts and better social texts. It can only preview: a person saves, an Admin approves.
- It sees no lead, no cardholder and no conversation: its account has the growth role, and `app.role_door` refuses the rest.
- What waits for it: one round a week when jobs, lost links or approved posts are open, and each community post that came back with a note.
- A growth person now opens Agents, the Guide and the Academy. The academy path Growth has three sections.

Test: db/tests/85_growth_agent.sql, db/tests/66_role_agents.sql.
