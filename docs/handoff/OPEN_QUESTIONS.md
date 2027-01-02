# PiggyBank open questions

Only decisions that block building. Each has a default; work proceeds on the default until the owner answers. Answers go into settings or `docs/KNOWLEDGE_BASE.md`.

| # | Question | Blocks | Default if no answer |
|---|---|---|---|
| 1 | How does the card issuer let us modify the cardholder portal (API with docs, a white-label front end, or an embed)? How do cardholders sign in today? | R2 | Build our own portal front end on the issuer's server API through an adapter with a fake; cardholders sign in by email magic link. If the issuer offers only an embed, R2 becomes a branded wrapper with deep links and shrinks to M. |
| 2 | Crypto payment flow for concierge orders and licence invoices: which tokens and chains, own wallets or a processor? | R3 | USDT and USDC on the chains the owner lists, paid to the owner's own receiving addresses, confirmed on chain by a block explorer API; no custodial processor. |
| 3 | Where do the code and server live (separate GitHub account or organisation, hosting provider and region)? | R1 | A separate GitHub organisation for PiggyBank, one small VPS at a mainstream provider in the owner's own separate account, Cloudflare free plan in a separate account. |
| 4 | Concierge licensing terms: price, billing period, who is the first licensee? | R4 | Monthly licence fee per licensee as a setting, invoiced in crypto; PiggyBank itself is licensee one (the cardholder widget) so the white-label path is used from day one. |
| 5 | Staff and support: who answers Telegram and the inbox, in which hours and languages? | R1 | Owner and up to two support staff with their own sign-in and TOTP; English; replies within the hours set in settings, an auto-reply outside them. |
| 6 | Which developer accounts publish the PiggyBank apps, and will the stores accept them? | R2A | PiggyBank's own Apple Developer Program and Google Play Console accounts (separate from the platform, as a standalone build), enrolled by the entity that runs the card programme. If Apple or Google refuse a non-KYC card app, ship the Android app outside Play (direct download from the site) and keep iOS as the installable web app until the issuer partnership satisfies review. |
| 7 | AI helpers per team role (REQ-020): the rule says every business gets them, the shared rule book leaves PiggyBank out. Which holds? | Answered December 24 (REQ-050): every staff role gets one | Built, one agent for each staff role, off until an Admin switches it on (docs/agents). |
| 8 | Which company name and address stand on the site, the emails and the investor pages? | Go-live | The brand name only, until the legal name is typed in Admin, Settings. |
| 9 | May a gift of points go out by email to readers in the UK, the EU and Australia (REQ-088)? | Adding such a country to the list | Settled for now by 0140: points only to people we know are in a country an Admin allows (Canada at first); everybody else gets words without points. |
