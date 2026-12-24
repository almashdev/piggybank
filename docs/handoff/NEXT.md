# Next

State on December 24, 2026: everything in `docs/handoff/BUILD_PLAN.md` is built and checked in CI. Nothing is live, because there is no server yet.

1. Go live: docs/handoff/GO_LIVE.md. The first owner step is the GitHub organisation, the second the server.
2. REQ-075 to REQ-084 (`docs/owner/requirements.md`): money rules, approvals, server, account pages, bot, team portals, growth desk, public site, emails and terms, phone app.
3. When the issuer's API arrives: the live client in `src/integrations/issuer/blowfish.ts` against `docs/product/ISSUER_REQUIREMENTS.md`, then `conformance.ts` with `ISSUER_SANDBOX=1`.
4. With the first AMLBot key: compare the request and answer fields with their documents (`src/integrations/screening/index.ts`).
5. With the first social keys: reading and answering comments on Instagram, Facebook, X and TikTok exists only in the fakes; check X picture upload and TikTok links.
6. Encrypt uploaded files with our own key before they go to the bucket (docs/runbooks/restore.md says what is encrypted today).
7. Not for now: passkeys, Apple Pay and Google Pay (they wait for the issuer).
