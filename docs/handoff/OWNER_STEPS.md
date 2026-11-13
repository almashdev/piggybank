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

## Later releases

| # | Step | For |
|---|---|---|
| 12 | Ask the card issuer for API credentials or the portal kit; store with `pb secret set`. | R2 |
| 13 | D-U-N-S number, Apple Developer Program and Google Play Console in PiggyBank's own name. | R2A |
| 14 | Type the receiving wallet addresses per chain in Admin yourself. Claude never handles keys or seed phrases. | R3 |

## Decisions taken by default (say if any is wrong)

- Hosting: its own small server (Next.js standalone in a container behind Caddy, Postgres beside it), Cloudflare for DNS and proxy only. Owner rule of 2026-11-13: no Vercel, no Cloudflare Workers. PiggyBank stays on its own server, not the shared company server, because it is a standalone brand.
- Careers: the careers page publishes `/careers/feed.json` in the fixed contract shape (`roles` and `updated_at`); the central careers page reads it. Applications for PiggyBank roles stay on this site.
- Prize game: built, switched off, and with no prizes. It opens only when you add prizes you will honour.
- Search Console: the connection is not built yet (it needs the Google sign-in of step 8 in SETUP.md); sitemap, robots, IndexNow and the quality gate are.
