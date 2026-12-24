# PiggyBank master spec

What PiggyBank is, what it sells, pricing and fees, roles and portals, workflows, integrations and accounts, the owner's rules, what is done, what is open and known bugs. Written Dec 4, 2026 (sections 8 to 10 updated Dec 23) for the move to the Claude Code project (one project for all businesses, one repo each).

How to use it: this file summarises. The rules with the owner's words, dates and Done when lines are in `docs/owner/requirements.md` (REQ ids below). Build detail: `CLAUDE.md`, `docs/handoff/` (BUILD_PLAN, OPEN_QUESTIONS, SEO_PAGES, GO_LIVE, NEXT), `docs/runbooks/`, the knowledge base and `docs/releases/`. Never write account, card or ID numbers, keys or personal details here.

## 1. What it is

A crypto card brand (debit and credit card funded with crypto). The marketing site sends visitors to the Telegram bot (the main call to action); cardholders use a cardholder portal the card issuer agreed may be fully modified; a white-label concierge discount service for cardholders is also licensed to other businesses. Lowest priority of the builds. Domain: piggybank.cards.

## 2. Offerings

- Crypto card in tiers, with rewards on every dollar spent
- Telegram bot that controls everything
- Concierge discount service (also licensed to businesses: iframe widget, business admin portal, white-label email)
- Referral earnings paid into the card

## 3. Pricing and fees

Every price and fee is a setting an Admin can change, never a constant in code. Values marked OPEN_QUESTIONS are working defaults the owner has not confirmed.

- Points: minimum redemption 2,000 points = $10, never cashed out (platform REQ-007)
- Funding fee only; "No FX fees" is said on the site
- Concierge licence: a monthly fee per licensee, invoiced in crypto (OPEN_QUESTIONS 4)

## 4. Roles and portals

| Role | Does |
|---|---|
| Super admin | Everything |
| Admin | Operations |
| Support | Telegram and inbox |
| Business admin | Concierge licensee |
| Cardholder | Card, points, concierge |

Staff sign in on this site with a password and an authenticator code. Every Admin upgrade also goes to each relevant staff portal. The careers page and its applications stay on this site.

## 5. Workflows

- Visitor > Telegram bot > card order and funding > spend > points from the issuer feed (refunds reverse points) > redemption
- Concierge: cardholder buys a discounted service, paid in crypto

## 6. Integrations and accounts

All in PiggyBank's own name (docs/handoff/GO_LIVE.md). None exists yet.

| Service | Use |
|---|---|
| Own server | App, Postgres, uploaded files; the test copy beside it |
| Backup bucket | Encrypted dumps, database changes and settings; uploaded files |
| Cloudflare | DNS, proxy, bot check on forms |
| GitHub | Source of truth for code and database; CI and deploys |
| Amazon SES | Every email |
| Telegram | The bot, the inbox, urgent notices, server alerts. No phone line |
| Payments | Crypto (USDT and USDC on the chains the owner lists) to its own wallets; no card processor (OPEN_QUESTIONS 2) |
| Blowfish | The card issuer; its deposit addresses fund the card |
| AMLBot | Second check on deposits |
| Google | Search Console; Firebase for phone alerts |
| Chat replies | Plain code from the FAQ; the rest goes to a person. No outside AI |
| App stores | Own Apple and Google developer accounts |

## 7. The owner's rules

Each with its wording, status, proof and test: `docs/owner/requirements.md`. In one line each:

- Its own server, accounts and brand; no link to any other company's system (REQ-002, 007, 011, 015).
- Never ask for identity documents; copy never promises anonymity from the law (REQ-016).
- Rewards on every dollar spent, card tiers, a bot that controls everything, posts approved by staff (REQ-014).
- Crypto payments only; no Stripe, no Helcim (REQ-012). Books kept on the site, no Xero (REQ-019).
- Real apps in both stores (REQ-005). Thorough search pages with real facts only, at most 5 billion (REQ-004, 070 to 073, 086).
- One inbox, hottest leads first, growth desk (REQ-008, 009, 080, 081). Every notice mapped (REQ-021).
- Everything the owner asks is written down before work starts (REQ-013).

Also from the shared working rules (CLAUDE.md): output is final; answer, next steps, validation, edge cases; one combined CI run per release; fixes to a live site ship as hotfixes; push finished work without asking; plain short English, no em dashes; never guess a value.

## 8. What is done (Dec 23, 2026)

Built and passing the full checks. Not live: it needs its own server.

- Website, portals and phone app on one code base; database migrations up to 0064.
- Search pages on the shared visual board with real local data, sitemaps and share images.
- Lead dashboard, live chat in plain code, grouped alerts.
- Phone app for iPhone and Android in apps/piggybank-native; the store accounts and submission are owner steps.

Status of each instruction, with proof: `docs/owner/requirements.md`.

## 9. What is open

1. The live issuer client and block explorer adapter wait on outside answers.
2. The old marketing site lives in another repository; its copy and look still need porting.
3. The app on the App Store and Google Play (owner accounts).
4. Open questions and their defaults: `docs/handoff/OPEN_QUESTIONS.md`.

## 10. Known bugs and gaps

- None known beyond section 9. New ones go to `docs/owner/requirements.md` the same day.
