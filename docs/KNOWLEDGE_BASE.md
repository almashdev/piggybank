# PiggyBank knowledge base

Seed for each new session. Update at the end of every release.

## State (December 24, 2026)

Everything planned (R1 to R6, the phone app, investor portal, self-healing, lead dashboard) is built, with the December work of REQ-075 to REQ-084 on top; migrations up to 0086. Nothing is live: the server, the domain access and the email account are owner steps (docs/handoff/GO_LIVE.md). The issuer's live API is the one outside answer the card waits for.

The earlier marketing site lives in another repository that was never shared, so its copy, look and addresses are not carried over yet (docs/handoff/old-features.md). Add old addresses in Admin, SEO and facts, Redirects.

## How it is put together

- Next.js 16 App Router, TypeScript, `output: 'standalone'`. `src/proxy.ts`: crawler shield, cross-site write guard, nonce CSP, security headers.
- Database: tables in schema `pb`, functions in schema `app`. Every table has row level security and no policy. The server role (`service_role`) holds no table privilege and calls a pinned list of `app.*` functions (`db/tests/02_security.sql`). Staff reads and writes go through `app.door(p_sid, p_call, p_name, p)`: the database checks the session, the second step and the role on every call, so a suspended person is out on the next request. Door entries are rows in `app.door_entry`, added by each migration.
- Every response carries `x-schema`; `/api/health` returns `{ok, biz, version, schema, db_schema}`.
- `src/lib/db/repo.ts` is the only database module: `call(fn, {named args})`.
- The shared kit is the package `@almash/kit`, pinned by tag in `package.json` and imported as `@almash/kit/<module>`. It is never copied or edited here; docs/runbooks/move-org.md says how it travels inside this repository after the move to our own organisation.
- Server: one machine, `infra/` (docs/hosting/README.md). `scripts/test-db.sh` builds its test database with the same template as the server (`infra/pg/create-db.sql.tmpl`), so grants are tested as they will be.
- Uploaded files: `src/server/files.ts`, on the server in the volume mounted at `PB_FILES_DIR`.
- Test copy: `PB_STAGE=staging` (`src/lib/stage.ts`): not for search engines, and the only place besides a developer machine where the test issuer runs.
- Roles: super_admin (also manages the team), admin, support. One portal: `/staff` for everyone, `/admin` adds the admin pages.

## Routes

Cardholder: `/account` (card, support, data), `/account/sign-in` (email link, password, Telegram), `/account/sign-in/telegram`, `/account/settings` (email, password, Telegram), `/account/email` (confirm a new address), `/account/verify`, `/account/concierge`, `/account/business`.
Public (R3): `/reviews`, `/search`, `/r/<code>` (partner link), `/partners/<code>/<key>` (partner's private page), `/sw.js`; account: `/account/invoices/<id>`.
Public: `/`, `/how-it-works`, `/fees`, `/faq`, `/contact`, `/play`, `/careers`, `/careers/[slug]`, `/legal/{privacy,terms,cookies}`, `/spend`, `/spend/[coin]`, `/spend/[coin]/[network]`, `/top-up/[coin]/[network]/from/[wallet]`, `/compare`, `/compare/[card]-vs-piggybank`, `/alternatives/[card]`, `/unsubscribe`, `/go/telegram`, `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, `/og`, `/indexnow.txt`, `/careers/feed.json`.
Public (December 2026): `/tiers`, `/vault`, `/concierge`, `/refer`, `/guides`, `/guides/<slug>`, `/support`, `/status`, `/transparency`, `/cardholder-terms`, `/rewards-terms`, `/freeze-policy`, `/delete-account`; account: `/account/delete`, `/account/security`, `/tg` (the account inside Telegram).
Team (December 2026): one inbox at `/staff/inbox` (Telegram, website chat, support, cases, social; the older addresses redirect), `/staff/growth`, `/staff/passkeys`, `/staff/townhall`, `/admin/books` (also repeating bills, invoices to anyone with the payer's page `/invoice/<key>`, and payments with their correction), `/admin/referrals?view=payouts`, `/admin/profit`, `/admin/licensing`, `/admin/transparency`, `/admin/alerts`, `/admin/telegram`, `/admin/documents`, `/admin/replies`.
Team (R3): `/staff/reviews`, `/staff/search`, `/admin/money`, `/admin/referrals`, `/admin/campaigns`, `/admin/usage`.
Team: `/sign-in`, `/sign-in/second-factor`, `/staff` (today, leads, inbox, visitors, todos, alerts, activity, bug), `/admin` (overview, settings, seo, emails, careers, games, health, audit, staff).
API: `/api/chat`, `/api/push/subscribe`, `/api/push/pull`, `/api/track`, `/api/consent`, `/api/health`, `/healthz`, `/api/tick`, `/api/live`, `/api/unsubscribe`, `/api/webhooks/telegram`, `/api/webhooks/ses`.

## Tables (schema pb)

audit_log, setting, staff, staff_recovery_code, session, activity, todo, alert, alert_seen, bug_report, job_run, owner_step, visitor, visitor_signal, signal_weight, lead, lead_note, consent, tg_start, tg_chat, tg_message, notification_outbox, email_suppression, seo_coin, seo_network, seo_pair, seo_wallet, seo_card, seo_synonym, seo_fact, redirect, indexnow_queue, job_posting, job_application, sync_state, game_prize, game_play, cardholder, cardholder_login, cardholder_session, card_snapshot, support_message, business, business_member, offer, pay_address, concierge_request, payment, fake_chain_tx, cardholder_email_change, cardholder_tg_token, reminder, tax_rule, promo_code, invoice, referral_partner, referral_click, referral_visitor, referral_commission, review, usage_day, push_subscription, push_notice, chat, chat_message, campaign, campaign_send, search_query. In schema app: schema_migrations, schema_marker, rate_limit_hits, live_topic, door_entry, audit_tables.

## Integrations and env var names

Telegram bot (`src/integrations/telegram`, real and fake), email (`src/integrations/mail`: Amazon SES for every email, fake), chat replies in plain code from the FAQ (`src/integrations/llm`), web push (`src/integrations/push`: VAPID without payload, fake), issuer and explorer (fake, live stubs), Turnstile, IndexNow. Names are in `.env.example`; values are never in the repository.

## Jobs (minute tick, `src/server/jobs.ts`)

telegram (send queued bot messages), email (send the outbox), leads_unassigned, payments (concierge), push, campaigns, reminders and review asks (5 min), chat_close (5 min), usage (5 min), indexnow (5 min), health (5 min), purge (daily).

## Switches (Admin, Settings)

- `issuer_mode`: off, fake or live. Off by default. Fake is the built-in test issuer.
- `concierge_on`: off by default. `payments_mode`: fake (test chain) or live.
- `account_password_on`, `telegram_login_on` (both on), `view_as_minutes`, `reminders_on`, `digest_on` and the reminder timings.
- R3: `chat_on` (on), `chat_ai_on` (off), `chat_ai_mode` (fake), `push_on` (off), `reviews_on` (on), `referrals_on` (on), the `usage_*_daily_max` ceilings.
- `games_on`, `site_closed_to_search`.

## Rules that are easy to break

- Nothing about a fee, limit, accepted coin, country or other card is written in code or copy. It is a fact row with a source and a date, entered in Admin. The fact writer and the copy check refuse legality, identity-check and guarantee wording.
- Pay figures never go in a job posting (the database refuses them).
- No other company is named anywhere in this repository's code, copy or emails.
- A view-as session is read only because `app._ch` switches its transaction to read only. A new cardholder function must start with `app._ch_need` (or `_ch`) so it is covered, and must not catch its errors around a write.
- The issuer is asked by its own reference once known (`cardholder.issuer_ref`), so a change of email keeps the card.
- Reviews are real only: never insert, edit or seed a review. The trigger on `pb.review` refuses it and the tests check it.
- No tax rate, promo code or partner rate is written in code or a migration: they are rows entered in Admin.
- The server posts push only to the push services in `allowedEndpoint` (and the same list in the table check). Do not widen it without a reason.
- An AI reply goes out only through `safeReply`; anything it drops is a hand-over to a person.
- Marketing mail needs `unsubscribe_url`; the database refuses it otherwise.
- A new server-callable function must be added to the list in `db/tests/02_security.sql` in the same commit.

## Releases so far

r1 (site, leads, portal), r2 (cardholder portal on the switchable issuer adapter), r3 (concierge core), r2a (apps prep), migration 0009 (grants re-asserted for kit 0.1.1), migration 0010 (R2 completed: password, change of email, Telegram sign-in, view-as, reminders), migrations 0011 to 0013 (R3 completed: tax, promo codes, invoices, referral partners, reviews, chat with AI replies, campaigns, search, push, usage guard, email routing). Notes in docs/releases/.

R5 card platform (migrations 0026 to 0031): money ledger in USD cents (`pb.money_*`), tiers and Vault units, cards and controls, the Blowfish issuer adapter with the fake issuer, simulator and conformance suite, funding quotes with the 4% fee shown first, points, cases with promised times, disputes, referral payouts into card balances, status and transparency pages, the Telegram bot (`src/features/card/bot.ts`). Cardholder operations go through `app.ch_get`/`ch_do` (web) and `app.bot_get`/`bot_do` (bot), listed in `app.holder_op`. See docs/releases/r5-card.md and docs/handoff/NEXT.md.

R6 (migrations 0032 to 0034): self-referral holds by device, wallet and payout card (`pb.holder_signal`), dispute evidence in the private file store (`src/server/files.ts`, `/account/evidence`), the opt-in leaderboard, team broadcasts with a second Admin (`pb.broadcast`, `/a_broadcast`), physical card orders with a sealed address (`src/features/card/address.ts`), one staff alert (`app._staff_alert`), the Social module (`pb.social_*`, `src/integrations/social`, `src/server/social.ts`, `/admin/social`, `/staff/social`), Blowfish funding as the default (`depositAddress`, `depositRate`, `deposit.seen` in the issuer adapter; fallbacks off; AMLBot screening as a second layer, `src/server/deposits.ts`), the simulator never in production (`src/lib/stage.ts`, `PB_STAGE`), and separation from shared infrastructure. See docs/releases/r6.md.

After R6 (migrations 0037 to 0064), one change record each in docs/changes/: investor portal (0038), Guide me (0039), self-healing (0042), one-tap staff terms (0043), desks and reports (0045), What's new (0047), Search Console sync (0048), phone alerts (0050, 0053), crawler watch (0052), bug reports with pictures (0054), data checks (0056, 0057), social calendar (0059), content freshness (0061), cookie jar game (0062), lead dashboard (0063).

December 2026 (migrations 0068 to 0086): money safety (0068), access and approvals (0069), the cardholder account (0070, 0071), the bot, the account inside Telegram and groups (0072, 0073), the team's desk (0074), the growth role and desk (0076), books at daily rates, bills, profit and licensing (0077), the public site's figures (0078), status, transparency, terms and staff alerts (0079), deleting an account (0080), one brand (0082), the review's fixes (0084), the Growth agent (0085), guides (0075, 0083, 0086). A new table about a cardholder must be sorted in `app.deletion_erase` (db/tests/80). A function a later migration replaces must keep what earlier ones patched into it.

The phone app (REQ-084) does every account action of the site through `/api/m/v1/account/act`; an action in `ISSUER_OPS` (`src/server/mobile-account-lib.ts`) also tells the issuer at once, from the site and the app alike. Asking for a sign-in link sends a small proof of work (`src/lib/auth/pow.ts`, 16 bits: 20 took a phone's script engine 20 to 40 seconds) that the app works out while the person types (`apps/piggybank-native/src/pow.ts`), and every call carries a random install id (`x-pb-install`). A Growth person gets Team tabs of their own (`src/growthRole.ts` in the app, `src/features/growth/role.ts` on the site: keep both the same). After a change to a screen or an answer, run `scripts/render/run.mjs record` from fresh sample data so the sample build has it.

Role agents (migrations 0066 and 0085, REQ-050): one agent for each staff role (support, growth, admin, super_admin), all off until an Admin switches them on. Texts and tools in `docs/agents`; change them there, then add a migration with the output of `node node_modules/@almash/kit/bin/agents-sql.mjs`. What waits for a role: `app._agent_work`. Who an agent may write to, whose record it may open and what it may say: `app._agent_may`, `app._agent_people`, `app._agent_words` (migration 0094) and `app._agent_refusal` (0091). A new fee or price goes into `app._agent_own` (site_facts) and `app._agent_fees` together. How an agent passes the staff door with a session nobody else can use: `app._agent_door`. The runner calls `POST /api/agent`; the Agents page is `/staff/agents` and `/admin/agents`. Public texts say that the team answers, that a simple question may get an automated answer first and that a person can be asked for: keep that wording. The agent never publishes a review, because the site promises that a person reads each one.

Later in December (migrations 0087 to 0093): guides and academy (0087, 0092), invoices without a buyer email (0088), the list of missing facts and five search pages (0089), money rules after the third review (0090), rules for agents, sign-in, erasure and shared phones (0091), the widget, the Dynamic Island card and alerts that open their page (0093, `src/server/glance-view.ts`, `docs/notifications/map.json`). Kit 0.71.1: a person picks what the widget shows and a chip counts what waits elsewhere (guides: 0096). The real app on Simulators, signed in as every person: workflow `apps-native-look` (docs/apps/README.md).

December 26 (0120, REQ-090): who waits for an answer is `app._agent_waits`, and `app.waiting_sweep` raises the alerts and the Admins' email. A new automatic message to a person asks `app._person_only` first. A new email that names a time limit goes on the list in `src/server/mail-limits.ts`. A job that sends returns how many went and calls `allFailed`. `src/server/page-faults.ts` holds what a page may carry: a new outside script must be added there.

Holiday greetings (migration 0108, REQ-088, off): `app.greeting_open`, `greeting_next` and `greeting_queue` run as the job `greetings`; who may get one is `app._greeting_people` and `app._greeting_may`, why nothing goes is `app._greeting_off`. A gift of points is a `promo` lot with a `gift_key`, once a person and holiday. Points only in a country of the setting `greeting_points_countries` (0141): `app._greeting_no_points` says why a person gets none.

January 1 (migration 0132, REQ-150): what people leave unfinished, leads nobody took and chat answers nobody saw run in the job `follow_ups` (`app.job_follow_ups`, every five minutes; each part takes the time as a parameter and works by day). A new email to an address typed in a form goes on the list in `app.email_queue`, so it shares the small daily number, and it carries no typed words. A business writes to a cardholder only through `app._biz_words`. "Nothing was charged" is said only while `quoted_at` is null. A bounce goes through `app.email_bounced`.

January 2 (migration 0150, REQ-095): the inbox is one row a person (`app._inbox_people`); what the team decided about a conversation is in `pb.inbox_state` under the key of its To do (`tg:`, `mail:`, `chat:`, `support:`, `lead:`). An email joins an account only when a person of the team links it; emails from one address are one row (`app._inbox_same`).

## Open

See docs/handoff/NEXT.md and docs/handoff/GO_LIVE.md.

R6 follow-up (migrations 0035, 0036): Social media files (`pb.social_post.media_*`, private bucket key `social/yyyy/mm/uuid.ext`, `src/integrations/social/media.ts` reads the type and MP4 length from the bytes, caps in settings `social_media_*`, upload at `/staff/social/media`, signed public link `/api/social-media/<token>` with a life of `social_media_link_secs`, the file's hash is part of the approval hash, an image or video post without its file is a linter error and `social_due` skips it). Attribution: every post link carries `utm_content` (first 8 characters of the variant id); `pb.visitor.utm` keeps the first tagged visit, `pb.lead.first_utm` and `pb.cardholder.first_utm` / `signup_post` copy it at sign-up through Telegram; the report counts sign-ups and first top-ups per post. Inbox (CARD_SPEC 7.4): `pb.social_inbox`, `pb.social_faq`, `app._social_route` (only fixed FAQ answers, labelled "AI reply from PiggyBank", never for a message about an account, money, a person's own problem, a long message or a request for a person; 3 a day per person), staff `Inbox` tab with the time left to reply (`social_reply_hours`), job `social_inbox` every 5 minutes through the adapters (fakes only have an inbox for now). Screenshots: `SCREENS=1` in smoke, CI only, PR label `full` or `e2e`.
