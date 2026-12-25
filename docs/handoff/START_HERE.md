# Start here

1. Read `CLAUDE.md` (how to work), then `docs/KNOWLEDGE_BASE.md` (what exists) and `docs/handoff/NEXT.md` (what is next).
2. The owner's instructions, each with its status, proof and test: `docs/owner/requirements.md`. A new instruction goes in there before the work starts.
3. Work on a branch, open a pull request, merge when `ci` is green. Once the server exists a merge to `main` goes live by itself.
4. All checks on one machine: `PB_PGURL=postgresql://postgres@127.0.0.1:<port>/postgres bash scripts/check.sh`.

| Question | File |
|---|---|
| How does it go live, and what must the owner click? | docs/handoff/GO_LIVE.md |
| How do I set up, restore or repair the server? | docs/runbooks/ |
| What is decided by default until the owner answers? | docs/handoff/OPEN_QUESTIONS.md |
| What was built in which release? | docs/releases/, docs/changes/ |
| Card rules, in detail | docs/product/CARD_SPEC.md |

PiggyBank stands alone: its own server, database, email account and sign-in, and no link to any other company's system. The only thing it shares is the code package `@almash/kit`, installed like any other package (docs/runbooks/move-org.md).
