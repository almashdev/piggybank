# Next

State (2026-11-21): R5 card platform built on `almash-rebuild` (migrations 0026 to 0031, `docs/releases/r5-card.md`, spec `docs/product/CARD_SPEC.md` with the owner's answers in section 8). Checked locally: types, lint, unit tests (issuer conformance, bot on the fake transport, formats), the database suite (card suite included). The full check runs in CI on the pull request.

## Next steps (in order)
1. Read the CI result of the pull request and fix what fails (the smoke run now covers the card path: bot sign-up, terms, first card, a top-up, a JIT decision, signed webhooks, statements).
2. Blowfish: when its API arrives, write `src/integrations/issuer/blowfish.ts` against it and run `conformance.ts` with `ISSUER_SANDBOX=1`; set `ISSUER_DISPLAY_ORIGIN` for its secure view. Until then issuer mode stays `fake` or `off`.
3. Funding processor and chain screening (open question 2): write the live `src/integrations/funding` client and the deposit watcher (`fund_watch_list` gives the addresses); the database side (`fund_deposit_seen`) is done.
4. BotFather (owner): set the webhook with the secret and `allowed_updates` message, callback_query, my_chat_member (Claude runs `setWebhook`, `setMyCommands` with `COMMANDS` from `src/features/card/bot.ts` at deploy).
5. Left from the spec (P1/P2): evidence file uploads on disputes (needs the storage module), the referral leaderboard, /a_broadcast, a physical card order form with a sealed shipping address (table `pb.card_shipment` is ready), passkeys, Apple and Google Pay, device and funding-wallet clustering for self-referral, Telegram Mini App with themeParams, Playwright screenshots of the new screens at 320 to 1440 and the Mini App at 360x640.
6. Social publishing (separate helper), the separate-server move and the hub stay out of this release.

## Still open from before
- Phone alerts through APNs and FCM once the keys exist (OWNER_STEPS 22).
- Hub card route exposure (audit finding 11), app attestation (finding 12), explorer block time (finding 10).
