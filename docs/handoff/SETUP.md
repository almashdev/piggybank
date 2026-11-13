# PiggyBank setup

Standalone: PiggyBank has its OWN accounts for everything. Nothing is shared with the Almash businesses (no Almash server, hub, SSO, shared phone line, AWS account, Cloudflare account or GitHub organisation). "Owner must click" lists only what needs the owner's identity, signature, payment or password; everything else Claude does by API or in the owner's browser. Never paste a secret into chat, a commit or a doc.

## Owner must click

| # | Step | When | Exact thing to click or type |
|---|---|---|---|
| 1 | GitHub home for the code | Before R1 | Create a separate GitHub account or organisation for PiggyBank (OPEN_QUESTIONS 3) and approve the Claude GitHub app on it. The existing marketing-site repo is moved there. |
| 2 | Server | Before R1 | Order one small VPS in PiggyBank's own provider account (payment is the owner's). Paste the IP address and the first login once. |
| 3 | Cloudflare | Before R1 | Create a separate Cloudflare account, add `piggybank.cards`, change the nameservers at the registrar to the two Cloudflare names. Create an API token (Zone DNS edit, Zone settings edit, Turnstile edit) in the browser Claude opens. |
| 4 | AWS for email | Before R1 | Create a separate AWS account (card and phone check are the owner's), then request SES production access (one form Claude pre-fills). |
| 5 | Backup keys | R1 | Save the two backup keys shown once into the password manager and tick the box. |
| 6 | Telegram bot | R1 | Open BotFather in Telegram and send `/token` for the existing bot (or let Claude do it in Telegram Web while signed in); paste the token into the server env with `pb secret set TELEGRAM_BOT_TOKEN`. |
| 7 | Staff sign-in | R1 | Open `https://piggybank.cards/sign-in`, set a password, scan the TOTP QR code, save the recovery codes. |
| 8 | Search Console | R1 | Sign in to Google once; click Allow on Admin > SEO "Connect Search Console". |
| 9 | Card issuer access | Before R2 | Ask the issuer for API credentials or the portal integration kit (OPEN_QUESTIONS 1) and paste the keys with `pb secret set`. |
| 10 | Crypto receiving addresses | Before R3 | Type the receiving wallet addresses per chain into Admin > Settings > Payments yourself. Claude never handles keys or seed phrases. |
| 11 | Resend fallback | R1 | Sign up with the brand email; Claude adds the domain and key. |
| 12 | App store accounts (PiggyBank's own) | Before R2A | Not Almash's accounts. D-U-N-S number for the PiggyBank company (developer.apple.com/enroll/duns-lookup, free, up to 5 business days); Apple Developer Program as an Organization with a PiggyBank Apple Account and two-step sign-in (US$99 a year, ID check); Google Play Console as an Organization (US$25 once, identity check). Then create an App Store Connect API key (App Manager) and a Play service account with release rights and paste both with `pb secret set` where Claude asks. |
| 13 | Push and store review | R2A | Sign in to a PiggyBank Google account so Claude creates the Firebase project; upload the Apple push key (APNs .p8) when Claude shows the screen; click Submit for review in App Store Connect and Play Console once Claude has uploaded builds, listing copy and screenshots. |

## Claude does

| Step | How |
|---|---|
| Server | Run the copied `infra/bootstrap.sh` (Docker, Postgres with slim Supabase set, Caddy, firewall 22/80/443 only, backup, WAL and files backup timers, health timer, restore test). |
| DNS | Proxied A records for `@`, `www`, `api` to the server; SSL Full (strict); Turnstile widget. |
| SES | Domain identity with DKIM and MAIL FROM `mail.piggybank.cards`, configuration set, IAM user limited to the domain, SNS bounces to `/api/webhooks/ses`. White-label licensee domains are added the same way in R4, one identity each. |
| Email aliases | Cloudflare Email Routing for hello@, support@, privacy@ forwarding to the inbox set in settings. |
| Telegram | Webhook set to `https://piggybank.cards/api/webhooks/telegram` with a secret token; bot commands and menu button set by API. |
| Analytics | First-party beacon only; Cloudflare Web Analytics optional. |
| Search | Domain property verified by DNS TXT, sitemap submitted, IndexNow key file. |
| Google OAuth client | For Search Console only (redirect `https://piggybank.cards/api/google/search-console/callback`). |
| Uptime | Free outside monitor on `/api/health` (owner signs up only if the monitor requires his email). |
| Block explorer API (R3) | Free API keys for the chains in settings, stored with `pb secret set`. |
| CI | `.github/workflows/ci.yml` from the kit with deploy to the own server; GitHub environment `production`. |
| Google Business Profile | Not set up (online brand). |
| Payments | No card processor by default; the crypto flow is built instead (OPEN_QUESTIONS 2). |
| Apps (R2A) | `apps/piggybank` from the CarmaCars shell; icons and splash from the brand; `apple-app-site-association` and `assetlinks.json` served; Firebase project and FCM key on the own server; signing keys and store API keys in this repo's GitHub secrets; `apps.yml` uploads to TestFlight and the Play internal track; listing text filled by API. |
