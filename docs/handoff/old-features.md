# Old features: kept, dropped or planned (REQ-053)

This repository started with a README only. The earlier PiggyBank marketing site (Next.js, dark with pink accents, scroll animations, the Telegram bot as the main call to action) lives in another repository that was not available to read (`docs/KNOWLEDGE_BASE.md`, "What existed before"; owner step 19 in `docs/handoff/GO_LIVE.md`). So no earlier page, route, form or integration is known yet, and the table below lists only what the knowledge base records.

When the old repository is shared, read it file by file and add one row per page, route, form and integration: Kept with the current path, Dropped with the reason, or Planned with the release. `npm run check:old-features` fails when a Kept path does not exist.

| Old item | Kind | Status | Current path (Kept) or reason |
|---|---|---|---|
| Marketing pages (home, how it works, fees, questions, contact, legal) in the dark look with pink accents | page | Kept | `src/app/(site)/page.tsx`, `src/app/(site)/how-it-works`, `src/app/(site)/fees`, `src/app/(site)/faq`, `src/app/(site)/contact` |
| Telegram bot as the main call to action | integration | Kept | `src/integrations/telegram` |
| The old site's exact copy and look | content | Planned | Owner step 19 (docs/handoff/GO_LIVE.md): the old repository is needed to port the words and the look exactly |
| Redirects from the old addresses | route | Planned | Owner step 19 (docs/handoff/GO_LIVE.md): no old address is known yet; add them in Admin, SEO and facts, Redirects |
