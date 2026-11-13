# PiggyBank knowledge base

Seed for each new session. Update at the end of every release.

## State (2026-11-13)

R1, R2 (all rows; only the live issuer client is missing) and the R3 core are built and pass every local check. Nothing is deployed: there is no GitHub organisation, server or domain
access yet (docs/handoff/OWNER_STEPS.md). Next: the live issuer client (waits on the issuer's API, OPEN_QUESTIONS 1), the live block explorer adapter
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
- Kit 0.1.1: vendored unchanged in `packages/kit` (commit in `packages/kit/VENDORED_FROM`), imported as `@kit/...`.
- Roles: super_admin (also manages the team), admin, support. One portal: `/staff` for everyone, `/admin` adds the admin pages.

## Routes

Cardholder: `/account` (card, support, data), `/account/sign-in` (email link, password, Telegram), `/account/sign-in/telegram`, `/account/settings` (email, password, Telegram), `/account/email` (confirm a new address), `/account/verify`, `/account/concierge`, `/account/business`.
Public: `/`, `/how-it-works`, `/fees`, `/faq`, `/contact`, `/play`, `/careers`, `/careers/[slug]`, `/legal/{privacy,terms,cookies}`, `/spend`, `/spend/[coin]`, `/spend/[coin]/[network]`, `/top-up/[coin]/[network]/from/[wallet]`, `/compare`, `/compare/[card]-vs-piggybank`, `/alternatives/[card]`, `/unsubscribe`, `/go/telegram`, `/robots.txt`, `/sitemap.xml`, `/llms.txt`, `/llms-full.txt`, `/og`, `/indexnow.txt`, `/careers/feed.json`.
Team: `/sign-in`, `/sign-in/second-factor`, `/staff` (today, leads, inbox, visitors, todos, alerts, activity, bug), `/admin` (overview, settings, seo, emails, careers, games, health, audit, staff).
API: `/api/track`, `/api/consent`, `/api/health`, `/healthz`, `/api/tick`, `/api/live`, `/api/unsubscribe`, `/api/webhooks/telegram`, `/api/webhooks/ses`.

## Tables (schema pb)

audit_log, setting, staff, staff_recovery_code, session, activity, todo, alert, alert_seen, bug_report, job_run, owner_step, visitor, visitor_signal, signal_weight, lead, lead_note, consent, tg_start, tg_chat, tg_message, notification_outbox, email_suppression, seo_coin, seo_network, seo_pair, seo_wallet, seo_card, seo_synonym, seo_fact, redirect, indexnow_queue, job_posting, job_application, sync_state, game_prize, game_play, cardholder, cardholder_login, cardholder_session, card_snapshot, support_message, business, business_member, offer, pay_address, concierge_request, payment, fake_chain_tx, cardholder_email_change, cardholder_tg_token, reminder. In schema app: schema_migrations, schema_marker, rate_limit_hits, live_topic, door_entry, audit_tables.

## Integrations and env var names

Telegram bot (`src/integrations/telegram`, real and fake), email (`src/integrations/mail`: SES, Resend, fake), Turnstile, IndexNow. Names are in `.env.example`; values are never in the repository.

## Jobs (minute tick, `src/server/jobs.ts`)

telegram (send queued bot messages), email (send the outbox), leads_unassigned, payments (concierge), reminders (5 min), indexnow (5 min), health (5 min), purge (daily).

## Switches (Admin, Settings)

- `issuer_mode`: off, fake or live. Off by default. Fake is the built-in test issuer.
- `concierge_on`: off by default. `payments_mode`: fake (test chain) or live.
- `account_password_on`, `telegram_login_on` (both on), `view_as_minutes`, `reminders_on`, `digest_on` and the reminder timings.
- `games_on`, `seo_quality_gate`, `site_closed_to_search`.

## Rules that are easy to break

- Nothing about a fee, limit, accepted coin, country or other card is written in code or copy. It is a fact row with a source and a date, entered in Admin. The fact writer and the copy check refuse legality, identity-check and guarantee wording.
- Pay figures never go in a job posting (the database refuses them).
- No other company is named anywhere in this repository's code, copy or emails.
- A view-as session is read only because `app._ch` switches its transaction to read only. A new cardholder function must start with `app._ch_need` (or `_ch`) so it is covered, and must not catch its errors around a write.
- The issuer is asked by its own reference once known (`cardholder.issuer_ref`), so a change of email keeps the card.
- A new server-callable function must be added to the list in `db/tests/02_security.sql` in the same commit.

## Releases so far

r1 (site, leads, portal), r2 (cardholder portal on the switchable issuer adapter), r3 (concierge core), r2a (apps prep), migration 0009 (grants re-asserted for kit 0.1.1), migration 0010 (R2 completed: password, change of email, Telegram sign-in, view-as, reminders). Notes in docs/releases/.

## Open

See docs/handoff/OWNER_STEPS.md and the "Left for later" list in docs/releases/r1.md.
