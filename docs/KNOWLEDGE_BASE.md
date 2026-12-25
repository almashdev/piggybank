# PiggyBank knowledge base

Seed for each new session. Update at the end of every release.

## State (2026-11-13)

R1, R2 and R3 are built in full except the two live clients that wait on outside answers (the issuer's API and the block explorer) and pass every local check. Nothing is deployed: there is no GitHub organisation, server or domain
access yet (docs/handoff/OWNER_STEPS.md). Kit 0.1.3 is vendored. Next: the live issuer client (waits on the issuer's API, OPEN_QUESTIONS 1), the live block explorer adapter
(OPEN_QUESTIONS 2), then R2A (apps) and R4.

## What existed before

This repository started with a README only. The live marketing site (Next.js, dark with pink accents, scroll
animations, the Telegram bot as the main call to action) lives in another repository that was not available, so
there was nothing to inventory: no routes, forms, tables, integrations, env vars or jobs came across.

| R1 row | Before | Now |
|---|---|---|
| Marketing pages (home, how it works, fees, questions, contact, legal) | not in this repo | new, in the described look; the old copy and exact look still need porting (owner step 10) |
| Everything else in R1 | did not exist | new |

No old address is redirected yet because none is known. Add them in Admin, SEO and facts, Redirects.

## How it is put together

- Next.js 16 App Router, TypeScript, `output: 'standalone'`. `src/proxy.ts`: crawler shield, cross-site write guard, nonce CSP, security headers.
- Database: tables in schema `pb`, functions in schema `app`. Every table has row level security and no policy. The server role (`service_role`) holds no table privilege and calls a pinned list of `app.*` functions (`db/tests/02_security.sql`). Staff reads and writes go through `app.door(p_sid, p_call, p_name, p)`: the database checks the session, the second step and the role on every call, so a suspended person is out on the next request. Door entries are rows in `app.door_entry`, added by each migration.
- Every response carries `x-schema`; `/api/health` returns `{ok, biz, version, schema, db_schema}`.
- `src/lib/db/repo.ts` is the only database module: `call(fn, {named args})`.
- Kit 0.1.3: vendored unchanged in `packages/kit` (commit in `packages/kit/VENDORED_FROM`), imported as `@kit/...`. The 0.1.3 places module (Ontario municipalities) is vendored but not seeded: PiggyBank has no place pages; seed `places.sql.tmpl` as a migration only if R5 builds search terms x places.
- Roles: super_admin (also manages the team), admin, support. One portal: `/staff` for everyone, `/admin` adds the admin pages.

## Routes

Cardholder: `/account` (card, support, data), `/account/sign-in` (email link, password, Telegram), `/account/sign-in/telegram`, `/account/settings` (email, password, Telegram), `/account/email` (confirm a new address), `/account/verify`, `/account/concierge`, `/account/business`.
Public (R3): `/reviews`, `/search`, `/r/<code>` (partner link), `/partners/<code>/<key>` (partner's private page), `/sw.js`; account: `/account/invoices/<id>`.
Public: `/`, `/how-it-works`, `/fees`, `/faq`, `/contact`, `/play`, `/careers`, `/careers/[slug]`, `/legal/{privacy,terms,cookies}`, `/spend`, `/spend/[coin]`, `/spend/[coin]/[network]`, `/top-up/[coin]/[network]/from/[wallet]`, `/compare`, `/compare/[card]-vs-piggybank`, `/alternatives/[card]`, `/unsubscribe`, `/go/telegram`, `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, `/og`, `/indexnow.txt`, `/careers/feed.json`.
Team (R3): `/staff/chat`, `/staff/reviews`, `/staff/search`, `/admin/money`, `/admin/referrals`, `/admin/campaigns`, `/admin/usage`.
Team: `/sign-in`, `/sign-in/second-factor`, `/staff` (today, leads, inbox, visitors, todos, alerts, activity, bug), `/admin` (overview, settings, seo, emails, careers, games, health, audit, staff).
API: `/api/chat`, `/api/push/subscribe`, `/api/push/pull`, `/api/track`, `/api/consent`, `/api/health`, `/healthz`, `/api/tick`, `/api/live`, `/api/unsubscribe`, `/api/webhooks/telegram`, `/api/webhooks/ses`.

## Tables (schema pb)

audit_log, setting, staff, staff_recovery_code, session, activity, todo, alert, alert_seen, bug_report, job_run, owner_step, visitor, visitor_signal, signal_weight, lead, lead_note, consent, tg_start, tg_chat, tg_message, notification_outbox, email_suppression, seo_coin, seo_network, seo_pair, seo_wallet, seo_card, seo_synonym, seo_fact, redirect, indexnow_queue, job_posting, job_application, sync_state, game_prize, game_play, cardholder, cardholder_login, cardholder_session, card_snapshot, support_message, business, business_member, offer, pay_address, concierge_request, payment, fake_chain_tx, cardholder_email_change, cardholder_tg_token, reminder, tax_rule, promo_code, invoice, referral_partner, referral_click, referral_visitor, referral_commission, review, usage_day, push_subscription, push_notice, chat, chat_message, campaign, campaign_send, search_query. In schema app: schema_migrations, schema_marker, rate_limit_hits, live_topic, door_entry, audit_tables.

## Integrations and env var names

Telegram bot (`src/integrations/telegram`, real and fake), email (`src/integrations/mail`: SES for everything but marketing, Resend for marketing only, fake), the chat model (`src/integrations/llm`: test model and a live client that fails closed), web push (`src/integrations/push`: VAPID without payload, fake), issuer and explorer (fake, live stubs), Turnstile, IndexNow. Names are in `.env.example`; values are never in the repository.

## Jobs (minute tick, `src/server/jobs.ts`)

telegram (send queued bot messages), email (send the outbox), leads_unassigned, payments (concierge), push, campaigns, reminders and review asks (5 min), chat_close (5 min), usage (5 min), indexnow (5 min), health (5 min), purge (daily).

## Switches (Admin, Settings)

- `issuer_mode`: off, fake or live. Off by default. Fake is the built-in test issuer.
- `concierge_on`: off by default. `payments_mode`: fake (test chain) or live.
- `account_password_on`, `telegram_login_on` (both on), `view_as_minutes`, `reminders_on`, `digest_on` and the reminder timings.
- R3: `chat_on` (on), `chat_ai_on` (off), `chat_ai_mode` (fake), `push_on` (off), `reviews_on` (on), `referrals_on` (on), the `usage_*_daily_max` ceilings.
- `games_on`, `seo_quality_gate`, `site_closed_to_search`.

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
- Marketing mail needs `unsubscribe_url` and goes by Resend only; the database refuses the rest.
- A new server-callable function must be added to the list in `db/tests/02_security.sql` in the same commit.

## Releases so far

r1 (site, leads, portal), r2 (cardholder portal on the switchable issuer adapter), r3 (concierge core), r2a (apps prep), migration 0009 (grants re-asserted for kit 0.1.1), migration 0010 (R2 completed: password, change of email, Telegram sign-in, view-as, reminders), migrations 0011 to 0013 (R3 completed: tax, promo codes, invoices, referral partners, reviews, chat with AI replies, campaigns, search, push, usage guard, email routing of kit 0.1.2). Notes in docs/releases/.

R5 card platform (migrations 0026 to 0031): money ledger in USD cents (`pb.money_*`), tiers and Vault units, cards and controls, the Blowfish issuer adapter with the fake issuer, simulator and conformance suite, funding quotes with the 4% fee shown first, points, cases with promised times, disputes, referral payouts into card balances, status and transparency pages, the Telegram bot (`src/features/card/bot.ts`). Cardholder operations go through `app.ch_get`/`ch_do` (web) and `app.bot_get`/`bot_do` (bot), listed in `app.holder_op`. See docs/releases/r5-card.md and docs/handoff/NEXT.md.

R6 (migrations 0032 to 0034): self-referral holds by device, wallet and payout card (`pb.holder_signal`), dispute evidence in the private file store (`src/server/files.ts`, `/account/evidence`), the opt-in leaderboard, team broadcasts with a second Admin (`pb.broadcast`, `/a_broadcast`), physical card orders with a sealed address (`src/features/card/address.ts`), one staff alert (`app._staff_alert`), the Social module (`pb.social_*`, `src/integrations/social`, `src/server/social.ts`, `/admin/social`, `/staff/social`), Blowfish funding as the default (`depositAddress`, `depositRate`, `deposit.seen` in the issuer adapter; fallbacks off; AMLBot screening as a second layer, `src/server/deposits.ts`), the simulator never in production (`src/lib/stage.ts`, `PB_STAGE`), and separation from shared infrastructure (docs/handoff/SEPARATE_INFRA.md). See docs/releases/r6.md.

Role agents (migration 0066, REQ-050): one agent for each staff role (support, admin, super_admin), all off until an Admin switches them on. Texts and tools in `docs/agents`; change them there, then add a migration with the output of `node node_modules/@almash/kit/bin/agents-sql.mjs`. What waits for a role: `app._agent_work`. Who an agent may write to, whose record it may open and what it may say: `app._agent_may`, `app._agent_people` and `app._agent_words` (migration 0068). A new fee or price goes into `app._agent_own` (site_facts) and `app._agent_fees` together. The kit's seed carries no site list: `app.agent_setting.sites` is set in 0068 and kept. How an agent passes the staff door with a session nobody else can use: `app._agent_door`. The runner calls `POST /api/agent`; the Agents page is `/staff/agents` and `/admin/agents`. Public texts say that the team answers, that a simple question may get an automated answer first and that a person can be asked for: keep that wording. The agent never publishes a review, because the site promises that a person reads each one.

## Open

See docs/handoff/OWNER_STEPS.md and the "Left for later" list in docs/releases/r1.md.

R6 follow-up (migrations 0035, 0036): Social media files (`pb.social_post.media_*`, private bucket key `social/yyyy/mm/uuid.ext`, `src/integrations/social/media.ts` reads the type and MP4 length from the bytes, caps in settings `social_media_*`, upload at `/staff/social/media`, signed public link `/api/social-media/<token>` with a life of `social_media_link_secs`, the file's hash is part of the approval hash, an image or video post without its file is a linter error and `social_due` skips it). Attribution: every post link carries `utm_content` (first 8 characters of the variant id); `pb.visitor.utm` keeps the first tagged visit, `pb.lead.first_utm` and `pb.cardholder.first_utm` / `signup_post` copy it at sign-up through Telegram; the report counts sign-ups and first top-ups per post. Inbox (CARD_SPEC 7.4): `pb.social_inbox`, `pb.social_faq`, `app._social_route` (only fixed FAQ answers, labelled "AI reply from PiggyBank", never for a message about an account, money, a person's own problem, a long message or a request for a person; 3 a day per person), staff `Inbox` tab with the time left to reply (`social_reply_hours`), job `social_inbox` every 5 minutes through the adapters (fakes only have an inbox for now). Screenshots: `SCREENS=1` in smoke, CI only, PR label `full` or `e2e`.
