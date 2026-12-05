# PiggyBank go-live

What it takes to put piggybank.cards live on PiggyBank's own server, in order. Only the clicks a person must make are listed as owner steps; everything else Claude does by API once the sign-in exists. Checked 2026-11-20 against branch `almash-rebuild` (schema 0024). Nothing has been deployed and no DNS record was changed.

State today: R1 to R4.2 plus the R48 port (books, notification preferences, staff agreement, mobile API and Expo app, hub summary, skeletons and motion, BIMI logo, runtime Turnstile key). Local checks run so far: TypeScript, ESLint on changed files, unit tests, and the database tests that were touched (ledger, notifications, agreement, security pins). The production build, the full suite, the smoke run and the browser tests run in GitHub CI on the draft pull request `almash-rebuild` to `main`; this document is updated with their result (see "Check status" below). The security audit (Opus, against `docs/almash-port/security-checklist-reel.md`) is pending: `docs/handoff/NEXT.md`.

## Check status

| Check | Where | Status |
|---|---|---|
| Text, copy, learn, migration guard, emails | CI `check` job (`scripts/check.sh`) | Learn, migration and text checks pass locally; the rest wait for CI |
| Lint, types, unit tests, kit tests | CI `check` | Types and the touched unit tests pass locally; full run waits for CI |
| Database suite | CI `check` | Touched suites pass locally (01, 02, 21, 22); full suite waits for CI |
| Production build, smoke, SEO audit, end to end | CI `check` | Waits for CI (never run on the small machine) |
| Native app type-check and API client tests | CI `native` job | Waits for CI |
| Dependency audit | CI `check` (`npm audit --omit=dev`) | Waits for CI |
| Security audit against the 20-point checklist | Opus session | Pending |

## Owner clicks, in order

| # | Area | Exactly what to click | Browser or laptop on | Unblocks |
|---|---|---|---|---|
| 1 | Server and DNS | Order one small VPS in PiggyBank's own provider account and paste its address once. Sign in to Cloudflare when Claude asks; if `piggybank.cards` is not a Cloudflare zone yet, replace the two nameservers at the registrar with the two Cloudflare shows. Claude then makes every record by API: `@`, `www`, `api` (proxied), the email records (SES DKIM, SPF, DMARC, Resend), the BIMI record, the Search Console record, SSL Full (strict) and the bot-check widget | Yes | Everything below |
| 2 | Code home | Create the GitHub organisation for PiggyBank if it does not exist and approve the Claude GitHub app. In repo settings, Environments, `production`, confirm `DEPLOY_HOST` when Claude asks; Claude adds `DEPLOY_SSH_KEY` and `DEPLOY_KNOWN_HOSTS` | Yes | CI deploy |
| 3 | Email | Sign in to AWS when Claude asks and press Submit on the SES production access form (Claude pre-fills it). Paste the Resend API key (marketing only) | Yes | Every email |
| 4 | Telegram | In BotFather send `/token`; on the server `pb secret set TELEGRAM_BOT_TOKEN` | Yes | The bot, the inbox, urgent notices |
| 5 | First sign-in | Open `/sign-in` with the first password Claude gives, scan the authenticator code, save the ten recovery codes | Yes | Admin portal |
| 6 | Card issuer | Ask the issuer for API credentials; Claude stores them with `pb secret set`. Until then card data is off (fails closed) and the app shows "No card yet" | Yes | Card screen |
| 7 | Receiving wallets | Type the receiving address per chain in Admin, Settings yourself. Claude never handles keys | Yes | Concierge payments |
| 8 | The books | In Admin, Settings, check the books' currency (`ledger_currency`, default CAD) is the currency concierge prices are quoted in. Ask the accountant how concierge sales are treated (own revenue or agent), the tax rules per region, and who closes each month | No | Correct revenue and tax lines |
| 9 | Hub card | Say go: Claude generates the hub read key, stores only its SHA-256 as `HUB_READ_KEY_SHA256` on the PiggyBank server and the key itself in the hub | No | The PiggyBank card on the Almash hub |
| 10 | Legal | Have the privacy policy, terms, cookie page and the staff agreement (`src/content/staff-agreement.ts`) read by a lawyer, then switch off the draft line | No | Honest legal copy |
| 11 | BIMI | In Admin, Health, the BIMI step: a Verified Mark Certificate needs the PiggyBank trademark registered (or in use for the required period). Without it the DNS record is published without `a=` and mail apps that need a certificate ignore it. Apple Business Connect: sign in with a PiggyBank Apple Account and claim the brand | Yes | The logo in inboxes |
| 12 | Apps | D-U-N-S for the PiggyBank company, Apple Developer Program (Organization), Google Play Console, an Expo account, a Firebase project (APNs key and FCM). Separate from every other brand | Yes | Store apps, phone alerts |

Then Claude, with no further click: writes the server env file from the list below, creates the database and roles and runs migrations 0001 to 0024, starts the stack from `infra/`, installs the Caddy site and the minute timer, runs the CI `deploy` job from `main`, checks `/api/health` (schema 0024), sets the Telegram webhook, submits the sitemap and posts the update.

Texts: PiggyBank has no phone line and does not use the shared (647) 575-3377 line. Its urgent channel is a Telegram message; if Telegram fails for good the news is already in the cardholder's email and Updates page, and a to-do tells the team.

## Environment variables of the production build

Server env file (names in `.env.example`). Status: **every value is missing today** because the file has not been written. The public bot-check site key `TURNSTILE_SITE_KEY` is read at run time on the server, never baked into the build (the old `NEXT_PUBLIC_` name is gone).

### Required (the site or its jobs fail without them)

| Variable | What it is | Waits for |
|---|---|---|
| `APP_URL`, `APP_ENV` | `https://piggybank.cards`, `production` | Nothing |
| `DATABASE_URL` | Role `pb_server` on the server's Postgres | Claude: database created |
| `PB_COOKIE_SECRET`, `PB_IP_SALT`, `PB_KEY_ENC` | 32 random bytes each | Claude: generated on the server |
| `TICK`, `TICK_SECRET` | The minute timer and its key | Claude |
| `TELEGRAM_BOT_TOKEN`, `TELEGRAM_WEBHOOK_SECRET` | The bot | Step 4 |
| `TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Bot check on public forms | Step 1 |
| `EMAIL_FROM`, `AWS_SES_*`, `SES_SNS_TOPIC_ARN` | Account, staff and urgent email | Step 3 |
| `RESEND_API_KEY` | Marketing email only | Step 3 |

### Optional (each feature runs on its fake, or stays off, until set)

| Variable | Feature | Waits for |
|---|---|---|
| `HUB_READ_KEY_SHA256` | The hub's read-only card (`/internal/v1/summary`); without it the route answers 503 | Step 9 |
| `VAPID_*` | Browser push | Claude runs `scripts/vapid.mjs` |
| `APPLE_TEAM_ID`, `ANDROID_CERT_SHA256` | Universal links and app links for the app | Step 12 |
| `LLM_URL`, `LLM_MODEL` | AI chat replies on the server's own model | Server step |
| `SEARCH_SCOPE` | `core` at launch | Nothing |

Never set in production: `PB_DEV_INSECURE_COOKIE`, `PB_FAKE_INTEGRATIONS`.

### GitHub (repo `almashdev/piggybank`, environment `production`)

`DEPLOY_HOST`, `DEPLOY_SSH_KEY`, `DEPLOY_KNOWN_HOSTS`. For the apps workflow later: the Expo token, the Apple and Google store keys.

## What each R48 item became here

| Port item | State |
|---|---|
| 1 Speed: skeletons, brand loader, cached data | Done: `loading.tsx` for site, account, staff, admin; the logo-line loader; public reads were already cached with a last-good copy |
| 2 Motion tokens, logo line-draw, button states | Done: tokens in `globals.css` (ease-in-out, under 300 ms, hover only where hover exists, reduced motion), hero logo draws once, press squash, busy and success states |
| 3 Tips | Not applicable: PiggyBank has no staff-delivered service |
| 4 Comms fallbacks | Done: stale Telegram notices are dropped after 6 hours, a failed Telegram notice raises a to-do (the email and the Updates page already carry it), "alerts stopped" update when the last push device is dropped. There are no texts to fall back from |
| 5 Notification preferences | Done for cardholders (topic by email, push, Telegram; quiet hours; instant, daily, weekly digest; locked kinds) and for staff (push, daily email, quiet hours), in the site and the app |
| 6 Hiring and onboarding | Partly: staff agreement (NDA and non-solicit for all, non-compete for contractors only) signed before the academy; careers feed, application emails and the academy existed. Not done: referral-prefilled application, academy nudges, WhatsApp group links, suspension emails (PiggyBank hires nobody yet) |
| 7 Terms pop-up | Existing: version-based forced acceptance, logged as a consent. Staff are covered by the agreement version |
| 8 Data-check pop-ups | Not applicable: non-KYC, no addresses, IDs or names are collected |
| 9 Evidence and dispute kit | Not applicable: there are no fees charged against a customer. The invoice and the on-chain transaction id are the evidence |
| 10 Rewards | Not applicable: no birthdays are collected (non-KYC, least data) |
| 11 Social content calendar | Left: not started (docs/handoff/NEXT.md) |
| 12 SEO | Existing kit (sitemap, llms.txt, IndexNow, lead source tracking). Duplicate-lead merge existed |
| 13 Branded mail | SPF, DKIM and DMARC records are listed in step 1; BIMI logo `public/bimi.svg` (SVG Tiny PS, tested); the DNS record and Apple Business Connect are step 11 |
| 14 Guide accuracy gate | Done: `learn:check` passes, labels from the ledger package and the app are scanned |
| 15 Native app | Done in code: `apps/piggybank-native`, type-checked in CI. Phone-alert delivery waits for the keys (step 12) |
| 16 Security audit | Pending (Opus) |
| Ledger | Done: `packages/ledger`, migration 0021, Accounting page, CSV and PDF, monthly statement email, Toronto dates |
| Hub card | Done: `/internal/v1/summary` (bearer key, constant-time compare, rate limited) |

## Round 4 (2026-11-25)

No new owner step for this build.
