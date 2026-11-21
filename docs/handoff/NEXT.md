# Next

State (2026-11-21): R6 and its follow-up (migrations 0035, 0036: Social media files, sign-up attribution, the inbox) built on `almash-rebuild` (migrations 0032 to 0034, `docs/releases/r6.md`): self-referral holds, dispute evidence, the referral leaderboard, team broadcasts, physical card orders, Social publishing, Blowfish funding as the default path with AMLBot as a second layer, the simulator staging-only, and separation readiness (`docs/handoff/SEPARATE_INFRA.md`). Checked locally: types, lint, unit tests, the database suite; CI runs the build, the smoke run (new: issuer deposit webhook with screening, evidence upload, physical order, social generate, approve, publish and metrics) and the SEO audit.

## Next steps (in order)
1. Blowfish: when its API arrives, write `src/integrations/issuer/blowfish.ts` against it, including `depositAddress`, `depositRate` and the `deposit.seen` webhook (questions in `docs/product/ISSUER_REQUIREMENTS.md`), and run `conformance.ts` with `ISSUER_SANDBOX=1`.
2. AMLBot: check the request and answer fields against their API documentation with the first key before going live (`src/integrations/screening/index.ts`).
3. Social inbox live clients: write `inbox()` and `reply()` for Instagram, Facebook, X and TikTok against the real APIs (only the fakes have them); check X media upload and TikTok URL pulling with the first keys (TikTok needs the site's domain verified for URL pulling).
4. Social attribution: done by UTM (first tagged visit to lead and cardholder). Not done: the per-channel referral codes in the bot link (`ref_x`, `ref_tg`) and sign-ups that come by email instead of Telegram.
5. Social P1 left: Reddit (P2), the Telegram group anti-spam.
6. Screenshots: 375 and 1440 are made in CI only (PR label `full` or `e2e`, or a manual run; the PNGs are the artifact `piggybank-screens`); 320, 768 and 1280, and the academy lessons for Social and physical cards, are still open.
7. The move to PiggyBank's own GitHub organisation, Cloudflare account and server (SEPARATE_INFRA.md, owner steps 1, 3, 4).

## Still open from before
- Phone alerts through APNs and FCM once the keys exist (OWNER_STEPS 22).
- App attestation (audit finding 12), explorer block time (finding 10). Finding 11 (the hub card route) is fixed in R6.
- Passkeys, Apple and Google Pay (wait for the issuer), Telegram Mini App.
