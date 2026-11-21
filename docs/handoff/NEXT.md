# Next

State (2026-11-21): R6 built on `almash-rebuild` (migrations 0032 to 0034, `docs/releases/r6.md`): self-referral holds, dispute evidence, the referral leaderboard, team broadcasts, physical card orders, Social publishing, Blowfish funding as the default path with AMLBot as a second layer, the simulator staging-only, and separation readiness (`docs/handoff/SEPARATE_INFRA.md`). Checked locally: types, lint, unit tests, the database suite; CI runs the build, the smoke run (new: issuer deposit webhook with screening, evidence upload, physical order, social generate, approve, publish and metrics) and the SEO audit.

## Next steps (in order)
1. Blowfish: when its API arrives, write `src/integrations/issuer/blowfish.ts` against it, including `depositAddress`, `depositRate` and the `deposit.seen` webhook (questions in `docs/product/ISSUER_REQUIREMENTS.md`), and run `conformance.ts` with `ISSUER_SANDBOX=1`.
2. AMLBot: check the request and answer fields against their API documentation with the first key before going live (`src/integrations/screening/index.ts`).
3. Social media files: upload of images and videos to a post and a signed public link for Instagram and TikTok (they need a URL); until then Instagram and TikTok posts need the media added by hand.
4. Social attribution: tie sign-ups and first top-ups to posts by UTM and the per-channel referral codes (`ref_x`, `ref_tg`, ...); the columns and the report are ready, the matching is not written.
5. Social P1 left: the engagement inbox and auto-replies (7.4), Reddit (P2), the Telegram group anti-spam.
6. Playwright screenshots of the new screens at 320 to 1440 (definition of done 3) and the academy lessons for Social and physical cards.
7. The move to PiggyBank's own GitHub organisation, Cloudflare account and server (SEPARATE_INFRA.md, owner steps 1, 3, 4).

## Still open from before
- Phone alerts through APNs and FCM once the keys exist (OWNER_STEPS 22).
- App attestation (audit finding 12), explorer block time (finding 10). Finding 11 (the hub card route) is fixed in R6.
- Passkeys, Apple and Google Pay (wait for the issuer), Telegram Mini App.
