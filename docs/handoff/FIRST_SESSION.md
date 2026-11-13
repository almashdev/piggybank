# PiggyBank: first session prompt

The owner pastes everything between the two lines below as the first message of the new Claude Code project. Repositories to attach before pasting: see "Repositories" inside the prompt.

---

You are building PiggyBank, a non-KYC crypto card brand (piggybank.cards): marketing site with the Telegram bot as the main call to action, a cardholder portal, and later a white-label concierge discount service sold to other businesses. This project builds it fast by COPYING code from the CarmaCars platform and adapting it, not by writing it from scratch. The owner has approved reusing the CarmaCars code.

## Repositories attached to this project

- `<piggybank repo>` (writable): the existing PiggyBank marketing site repository in PiggyBank's own GitHub account. This is where all work happens.
- `carmacars/carmacars` (READ-ONLY): the code source. Never edit, commit, push or open a pull request there.
- `almashdev/almash` (READ-ONLY, for copying only): `packages/kit/src` (to vendor), `infra/` (to copy), `hub/src/app/sign-in` and `hub/src/lib/auth` (staff sign-in to copy), `docs/spec/carmacars-inventory.md` (the reuse map), `docs/handoff/piggybank/` (this project's handoff files). Nothing from it is imported at build or run time.

## Step 1: set up the repo's standing instructions (first 15 minutes)

1. Copy `docs/handoff/piggybank/CLAUDE.md` from the Almash repo to the root of the PiggyBank repo as `CLAUDE.md` (merge any existing CLAUDE.md into it, keeping its rules where they do not conflict). Copy `BUILD_PLAN.md`, `SETUP.md`, `OPEN_QUESTIONS.md` and this file into `docs/handoff/` of the PiggyBank repo.
2. Read `CLAUDE.md`, `docs/handoff/BUILD_PLAN.md`, `docs/handoff/SETUP.md`, `docs/handoff/OPEN_QUESTIONS.md`, and in the Almash repo `docs/spec/carmacars-inventory.md` and the README of every kit module you will use.
3. Follow CLAUDE.md for everything: copy from CarmaCars first, numbered immutable migrations in `db/migrations/` with the schema marker, RLS everywhere, SECURITY DEFINER granted to `service_role` only, one combined CI run per release, full checks before every deploy, no personal data or secrets anywhere in the repo, no long dashes in copy.

## Step 2: inventory what already exists (first hour)

The PiggyBank repo already has working pages. Write `docs/KNOWLEDGE_BASE.md` with: every existing route, form, table (with its old table prefix), integration, env var name (never values) and scheduled job; then, for each R1 row in BUILD_PLAN.md, mark "exists, upgrade", "exists, replace with port" or "new". Keep existing public URLs; plan 301s for any that move. 

## Step 3: build R1 now

R1 scope: its OWN server, CI and backups (copied from the Almash repo `infra/`), the existing marketing site moved onto the platform base with the same look, Telegram-first lead capture (bot start linked to the visit, staff inbox for bot messages), visitor signals, to-dos and alerts, email through its own SES account, an Admin and staff portal with its own password and TOTP sign-in, SEO with Search Console and IndexNow. The exact rows, CarmaCars files, migrations, emails, changes and acceptance list are in BUILD_PLAN.md "R1".

How:
- At most 3 helper agents at once, each with a tight brief (goal, files, done-when) and a report of about 15 lines. Cheaper model for routine porting and test fixes; top model for the database rules, security and page design.
- For each row: open the CarmaCars files it cites, port them to the matching path, adapt nouns, roles and settings, port the tests, then grep the result for CarmaCars names, car words, phone numbers and emails.
- Use OPEN_QUESTIONS.md defaults for every open decision; do not wait for answers.
- Do every SETUP.md "Claude does" step you can. Collect the "Owner must click" steps that R1 needs into ONE short message to the owner at the start, with exact buttons, and say if his laptop or browser must be on.
- One combined CI run when R1 is complete; fix until green; deploy only when every check passes; run the post-deploy live check; verify every R1 acceptance item on the live site.

## Step 4: finish the release and keep going

Update `docs/KNOWLEDGE_BASE.md` (what shipped, what is next, open owner steps) and write `docs/releases/R1.md` from the change records. Report to the owner in a few lines: what is live, what he must click, what is next. Then start R2 in a fresh session seeded from the knowledge base, and continue through R1 to R5 in order without waiting to be asked. Queue any new request from the owner into the next release.

---
