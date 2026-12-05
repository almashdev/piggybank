# Owner steps (only what needs your identity, payment or password)

Everything else is already built or is done by Claude once these exist. Nothing here was started for you: no account
was created, no DNS was touched, no browser was opened. Your laptop is not needed until step 1.

## Needed to put R1 live

| # | Step | Exact thing to do | Unlocks |
|---|---|---|---|
| 1 | Code home | Create a GitHub organisation for PiggyBank (separate from every other company) and approve the Claude GitHub app on it. | Pushing this repository and CI |
| 2 | Server | Order one small VPS (2 vCPU, 4 GB is enough) in PiggyBank's own provider account. Share the address and the first login once. | `infra/bootstrap.sh`, backups, deploys |
| 3 | Cloudflare (DNS and proxy only) | Create a separate Cloudflare account, add `piggybank.cards`, switch the registrar to the two nameservers it shows, create an API token (Zone DNS edit, Zone settings edit, Turnstile edit). | DNS, SSL, the bot check on forms |
| 4 | Email sending | Create a separate AWS account and submit the SES production access form (Claude pre-fills it). Sign up at Resend with the brand email (marketing mail goes there). | Email from `piggybank.cards` |
| 5 | Backup keys | When the server setup shows two backup keys, save both in the password manager. | Restorable backups |
| 6 | Telegram bot | In BotFather send `/token` for the PiggyBank bot. On the server: `pb secret set piggybank/TELEGRAM_BOT_TOKEN`. Then type the bot's username in Admin, Settings, Telegram. | The Telegram button, the inbox |
| 7 | First sign-in | Open `/sign-in` with the first password Claude gives you, scan the authenticator code, save the ten recovery codes. | Admin portal |
| 8 | Facts | In Admin, SEO and facts: switch on the coins and networks the issuer accepts and enter the issuer's fee schedule (each line with its source). | The fees page, coin pages, sitemap entries |
| 9 | Brand facts | In Admin, Settings: legal name, postal address (email footers need one), support email. | Email footers, the site footer |
| 10 | Existing site | Give Claude read access to the current piggybank.cards repository (or its export). | Porting the exact old look and copy, and 301s for old addresses |
| 11 | Legal text | Have the privacy, terms and cookie pages read by a lawyer; they are marked as working drafts. | Removing the draft line |

## Added by the R48 port (2026-11-20)

| # | Step | Exact thing to do | Unlocks |
|---|---|---|---|
| 18 | Hub read key | Say "go": Claude makes the key and stores its hash as `HUB_READ_KEY_SHA256` on the server and the key in the hub. No click. | The PiggyBank card on the Almash hub |
| 19 | Books | Check `ledger_currency` in Admin, Settings. Ask the accountant: are concierge sales PiggyBank's revenue or an agent's, which tax rule per region, who closes each month. | Correct books |
| 20 | Staff agreement | Have a lawyer read `src/content/staff-agreement.ts` before the first hire signs. | The academy for new staff |
| 21 | BIMI and Apple Business Connect | Trademark and a Verified Mark Certificate for the logo (`public/bimi.svg`); claim the brand in Apple Business Connect with a PiggyBank Apple Account. | The logo in inboxes |
| 22 | Phone app accounts | D-U-N-S, Apple Developer Program (Organization), Google Play Console, an Expo account, Firebase (APNs key, FCM) in PiggyBank's own name. | Store builds and phone alerts |

## Later releases

| # | Step | For |
|---|---|---|
| 12 | Ask the card issuer for API credentials or the portal kit; store with `pb secret set`. | R2 |
| 13 | D-U-N-S number, Apple Developer Program and Google Play Console in PiggyBank's own name. | R2A |
| 14 | Type the receiving wallet addresses per chain in Admin yourself. Claude never handles keys or seed phrases. | R3 |
| 15 | Ask your accountant which tax applies to concierge sales and in which regions, then enter each rule in Admin, Tax, codes and invoices. Until then quotes carry no tax. | R3 |
| 16 | Resend account for PiggyBank (marketing mail only); store the key with `pb secret set RESEND_API_KEY`. Without it campaigns are held, nothing else is affected. | R3 |
| 17 | For AI chat replies on the server's own model (no outside provider, no key): store `LLM_URL` and `LLM_MODEL` in the server env, then set `chat_ai_mode` to live and `chat_ai_on` to on. Until then the chat goes to a person. | R3 |

Nothing for you to click for web push: at the first deploy Claude runs `scripts/vapid.mjs` on the server and stores the three values with `pb secret set`; switch `push_on` on in Admin, Settings when you want it.

## Decisions taken by default (say if any is wrong)

- Hosting: its own small server (Next.js standalone in a container behind Caddy, Postgres beside it), Cloudflare for DNS and proxy only. Owner rule of 2026-11-13: no Vercel, no Cloudflare Workers. PiggyBank stays on its own server, not the shared company server, because it is a standalone brand.
- Careers: the careers page publishes `/careers/feed.json` in the fixed contract shape (`roles` and `updated_at`); the central careers page reads it. Applications for PiggyBank roles stay on this site.
- Website chat is on by default (a button on every public page; messages land in Staff, Website chat with an alert). AI replies, web push and campaigns do nothing until switched on or used.
- Reviews: only cardholders with a paid order can write one; the site ships with none and none can be added by the team.
- Referral partners earn on the order price after any discount and before tax. No partner and no rate exists until you add one.
- Email: SES only for account and staff mail, Resend only for marketing, no fallback between them (kit 0.1.2).
- Prize game: built, switched off, and with no prizes. It opens only when you add prizes you will honour.
- Search Console: the connection is not built yet (it needs the Google sign-in of step 8 in SETUP.md); sitemap, robots, IndexNow and the quality gate are.

## Card platform (R5)
- Blowfish: ask for the API documentation, sandbox keys and the webhook signing secret; send them `docs/product/ISSUER_REQUIREMENTS.md`. Keys go to the server with `pb secret set BLOWFISH_API_URL`, `BLOWFISH_API_KEY`, `BLOWFISH_WEBHOOK_SECRET` (never in chat). Until then the card platform runs on the test issuer.
- Funding is Blowfish's own deposit addresses (decided 2026-11-21): nothing to set up beyond the Blowfish keys above. (Optional fallbacks BTCPay, NOWPayments and OxaPay are built but switched off.)
- Chain screening: open an AMLBot account (pay per check) and store `pb secret set AMLBOT_ACCESS_ID` and `AMLBOT_ACCESS_KEY`. Until then deposits rely on Blowfish's own screening, or wait as pending if it gives none.
- BotFather: nothing to click; Claude sets the webhook and the command list at the first deploy with the bot token you already stored.
- The issuer simulator never runs in production. Test days use the staging server (`PB_STAGE=staging`).

## R6: social, own infrastructure (2026-11-21)
| # | Step | Exact thing to do | Unlocks |
|---|---|---|---|
| 23 | Own GitHub organisation | Create the PiggyBank GitHub organisation and approve the Claude GitHub app on it (same as step 1). Claude moves the repository. | docs/handoff/SEPARATE_INFRA.md |
| 24 | Own Cloudflare account | Same as step 3, in an account used only for PiggyBank. | DNS, SSL, Turnstile |
| 25 | Server purchase | Approve the quote in SEPARATE_INFRA.md (about EUR 15 to 25 a month with staging and offsite backups) in PiggyBank's own provider account. | The production and staging servers |
| 26 | X | Create the @PiggyBank developer app (pay per use), buy a small credit balance, authorise it on the brand account. Claude stores the token with `pb secret set X_USER_TOKEN`. | X posts and results |
| 27 | Telegram channel | Create the official channel, add the bot as an admin, tell Claude its @name (`TELEGRAM_CHANNEL_ID`). | Channel posts |
| 28 | Meta | A Meta Business account with the Facebook Page and the Instagram Business account linked, then App Review for `instagram_content_publish`, `pages_manage_posts` and `threads_content_publish`. Claude prepares the review text. | Instagram, Facebook, Threads |
| 29 | TikTok | A TikTok developer app with the Content Posting API; apply for the audit. Until it passes, TikTok posts are tasks to post by hand. | TikTok direct posts |
| 30 | Social approvers | Tell Claude who approves social posts and who holds the compliance role (the second approval). | The approval queue |
| 31 | Meta paid ads (D10) | Only if you want paid crypto posts on Meta: ask Meta for written permission, then switch `social_meta_paid_ok` on. | Paid Meta posts |

