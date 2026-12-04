# PiggyBank master spec

What PiggyBank is, what it sells, pricing and fees, roles and portals, workflows, integrations and accounts, the owner's rules, what is done, what is open and known bugs. Written Dec 4, 2026 for the move to the Claude Code project (one project for all businesses, one repo each).

How to use it: this file summarises. The rules with the owner's words, dates and Done when lines are in `docs/owner/requirements.md` (REQ ids below). Build detail: `CLAUDE.md`, `docs/handoff/` (BUILD_PLAN, OPEN_QUESTIONS, SEO_PAGES, GO_LIVE, OWNER_STEPS), the knowledge base and `docs/releases/`. Rules for every Almash business: almashdev/almash `docs/owner/requirements.md` and its master spec. Never write account, card or ID numbers, keys or personal details here.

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

Staff sign in through the Almash hub (single sign-on). Every Admin upgrade also goes to each relevant staff portal. Hiring pages feed the central Almash careers page. (PiggyBank keeps its own sign-in and is not in the hub.)

## 5. Workflows

- Visitor > Telegram bot > card order and funding > spend > points from the issuer feed (refunds reverse points) > redemption
- Concierge: cardholder buys a discounted service, paid in crypto

## 6. Integrations and accounts

| Service | Use |
|---|---|
| Own server (separate from Almash) | App, Postgres, storage |
| Cloudflare | DNS, proxy, WAF, Turnstile |
| GitHub | Source of truth for code and database; CI |
| Amazon SES | All transactional and staff email; Resend for marketing only |
| Phone | its own support channels (Telegram first); not the Almash line |
| Payments | PiggyBank takes payments in crypto (USDT and USDC on the chains the owner lists) to its own wallets; no card processor and no Stripe (OPEN_QUESTIONS 2). |
| Google | Workspace mailbox and aliases, Search Console |
| Server AI | Live chat and auto-replies; Gemini only for image generation |
| App stores | Own Apple and Google developer accounts |

## 7. The owner's rules (summary; full wording in the REQs)

- REQ-001 Port the CarmaCars Nov 28 hotfixes (not started)
- REQ-002 Own server and infrastructure like CarmaCars (not started)
- REQ-003 Every CarmaCars upgrade and fix is ported here by copying the code (in progress)
- REQ-004 SEO pages built from the CarmaCars SEO spec as the template (not started)
- REQ-005 An app launched on the App Store and Google Play, ranking high (not started)
- REQ-006 Live, with every part of the setup working (not started)
- REQ-007 Own branding everywhere; the owner's name never public (in progress)
- REQ-008 Shared staff tools from CarmaCars: central inbox, hottest leads first, PDF signing, tips, call helper (not started)
- REQ-009 Growth: Growth operator role, backlinks, ChatGPT profile, social content calendar, holiday promos (not started)
- REQ-010 Investor portal and self-healing site (not started)
- REQ-011 PiggyBank stays separate from Almash (not started)
- REQ-012 Card processor: Stripe and Helcim are out (not started)
- REQ-013 The master spec and this file hold everything; nothing lives only in chat (in progress)
- REQ-014 PiggyBank card platform rules (not started)
- REQ-015 Own build, own accounts, lowest priority (not started)
- REQ-016 No KYC wording; legal check (not started)

Also from the shared working rules (CLAUDE.md): output is final; answer, next steps, validation, edge cases; one combined CI run per release; fixes to a live site ship as hotfixes; push finished work without asking; plain short English, no em dashes; never guess a value.

## 8. What is done

R1, R2 and R3 are built and checked locally except the live issuer client and block explorer adapter, which wait on outside answers (docs/KNOWLEDGE_BASE.md). No GitHub organisation, server or domain access of its own yet. Not deployed.

Done REQs: none fully done with a test yet.

## 9. What is open, in order

1. Go live on the server with every setup item working (the "Live" REQ above); owner clicks taken to the last step.
2. Port the CarmaCars releases and hotfixes since Nov 28 by copying the code.
3. SEO pages rebuilt against the CarmaCars template, with the exact page count first.
4. The app on the App Store and Google Play.
5. Shared staff tools, growth and investor items.
6. Open questions and their defaults: `docs/handoff/OPEN_QUESTIONS.md`.

## 10. Known bugs and gaps

- docs/owner/requirements.md did not exist before Dec 4 (created with this spec).
- The old marketing site lives in another repository that was not available; its copy and look still need porting (owner step 10).
- Nothing is deployed on the Almash server yet, so no live check has been run.
