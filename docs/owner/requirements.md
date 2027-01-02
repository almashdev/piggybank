# Owner requirements (PiggyBank): standing rules

Every item below is a standing rule from the owner for PiggyBank. It stays in force until the owner removes or changes it. Each item has an ID (REQ-###), a status (done, in progress, not started), the owner's own words (short quote, or recorded wording where the exact words were not kept), the date first asked, the rule, a Proof line, a Test line and a "Done when" line. Created Dec 4, 2026 from the chat, memory and the queue doc.

How to use this file:
- Read it before any work in this repo.
- Add any new owner instruction here BEFORE work on it starts, with his words, the date and a Done when line. Update status, Proof and Test in the same commit as the work.
- Every helper brief quotes the relevant items verbatim. Commit messages name the REQ ids.
- "done" needs a Proof and a Test; `Test: GAP` records a missing test.

- Owner quotes stand as he said them, except that other companies' names are replaced by a description in [square brackets]. "The platform" is the shared code base the kit comes from; "the reference platform" is the site many features were first built on.

## 1. PiggyBank

### REQ-001 Port the reference platform Nov 28 hotfixes
- Status: done except the design kit guard (waits on the source: it is not on its main branch yet)
- Proof: the checklist below, each item with its file and line (checked on the code Dec 20, platform REQ-033)
- Test: src/app/portal-css.test.ts:5 and :12, src/lib/sitemap-guard.test.ts, src/lib/infra.test.ts:8 and :24, db/tests/36_definer_search_path.sql, db/tests/47_crash_todo_race.sql
- Asked: Nov 28 14:01
- Owner: "Apply every single one of these changes to [platform] builds as well, and make sure you haven't left any changes hanging."
- Rule: Each applicable reference platform Nov 28 hotfix is built here by copying its code, or struck with a one-line reason (platform REQ-033).
- Checklist (each: source commit, what, proof or reason):
  - [~] 411ae7e7 settings cache: STRUCK. Settings are read from pb.setting directly (db/migrations/0001_foundation.sql:197, app._setting_on); no cached settings row to clear.
  - [x] 411ae7e7 mask SQL values in logs. Proof: infra/mask-sql-errors.sed, infra/lib/migrate.sh:108 (deploy migrations), scripts/test-db.sh:13 (the database suite in CI, added Dec 20). Test: src/lib/infra.test.ts:8 'sql errors in the deploy log'.
  - [x] ddfd7354 a raised To do gives way on its key. Every job-raised To do already inserts with on conflict do nothing (for example db/migrations/0028_card_ops.sql:143); the one that did not, the crash To do of app.site_error_log, now gives way on todo_open_dedupe (db/migrations/0058_crash_todo_race.sql:18). Test: db/tests/47_crash_todo_race.sql.
  - [x] ddfd7354 live refresh on an error panel. Proof: src/components/client.tsx:83 (no refresh while [data-testid="error-panel"] is shown), src/lib/client-error/Recover.tsx:31 (the panel carries it; src/app/error.tsx:7 uses it). Test: src/app/portal-css.test.ts:12.
  - [x] ddfd7354 deploy SES line. Proof: infra/lib/deploy.sh:108 (ses_report: SES on or off, names a missing key, never a value), called at infra/lib/deploy.sh:185. Test: src/lib/infra.test.ts:24.
  - [x] ee7f4cfc sitemap fails with a reason. Proof: src/lib/sitemap-guard.ts:13 (503, Retry-After, x-pb-reason, logged), src/app/sitemap.xml/route.ts:12, src/app/sitemaps/[file]/route.ts:15. Test: src/lib/sitemap-guard.test.ts:12 and :21.
  - [x] b7ac4b3f phone tiles 3 a row. Proof: src/app/globals.css:93 (three a row under 40rem, a lone last tile takes the row). Test: src/app/portal-css.test.ts:5. Account menu part STRUCK: Sign out is a visible button in the side menu (src/features/portal/ui.tsx:31).
  - [~] 14892176 top bar direct buttons: STRUCK. The portal has no top bar with icons hiding pages; every page is a link in the side menu (src/features/portal/ui.tsx:23).
  - [ ] 2ed6b22f design kit guard: OPEN, waiting. Only on the source's hotfix-design branch, not on its main branch (Dec 20); port when it merges.
  - [x] 7d669f9e and 088cdae2 usage notices and Cloudflare wording: the usage page and its alerts name no mail provider (src/app/admin/usage/page.tsx). Wording check: no Worker, Cloudflare Email or Resend-limit text in src, emails, scripts, infra or .github (only src/content/deck-updates.json:119 'no Cloudflare Workers'). Test: GAP (a grep, no code).
  - [x] 34c6e64d pg_temp last. Proof: db/tests/36_definer_search_path.sql:4 (every definer function in app and public, failures named). Test: that assertion in the database suite.
  - [~] 86471cf3 academy quiz: STRUCK. src/app/staff/academy and src/app/admin/academy have no per-question no-AI note and no 'tries left' text (grep).
  - [x] 40f1160f process: hotfixes, no new release number. Proof: CLAUDE.md:21 (rule 11). Test: not testable, a written rule.
- Not applicable here: insurer rentals, referral credits from the source, partner e-sign, car or field-shift items, WhatsApp group names, ads facts, source-only branding.
- Done when: a checklist lists every Nov 28 item as built with a Proof and Test, or struck; the design kit guard is ported once it reaches the source main branch.

### REQ-002 Own server and infrastructure like the reference platform
- Status: in progress: the server commands are built and proven in CI; the server itself is an owner step
- Proof: infra/, docs/handoff/GO_LIVE.md, docs/runbooks/bootstrap.md
- Test: infra/tests/server.test.sh (CI job `server`): database, migrations, deploy, rollback, staging, backup and restore with the real commands; src/lib/infra.test.ts
- Asked: Nov 20, Nov 21, Nov 28
- Owner: "You also have to find me a server to buy for piggy bank as well as [platform]" / "No supabase or vercel" (Nov 28)
- Rule: PiggyBank runs on its own server with the same kind of stack (Cloudflare, Postgres from migrations, Amazon SES for every email), no Vercel and no Supabase cloud.
- Done when: piggybank.cards answers from its own server through Cloudflare.

### REQ-003 Every reference platform upgrade and fix is ported here by copying the code
- Status: in progress: every feature of the reference platform and of the kit has a line in the catalog (Jan 2 2027). Email intake is built and waits for the owner's setup (GO_LIVE step 13c). Open there: names for the agents, and a daily second reader of their messages once they are switched on
- Proof: docs/port/catalog.md, docs/port/port-log.md, docs/changes/2027-01-02-0144_watch.md, 2027-01-02-0145_people.md, 2027-01-02-0148_mail_in.md, 2027-01-02-0149_bills_invoices_payouts.md, 2027-01-02-0150_walk_and_calls.md, 2027-01-02-0153_money_and_accounts.md and 2027-01-02-0154_search_weeks.md
- Test: src/lib/catalog.test.ts (each line has a state and a proof or a reason), db/tests/99_zzzzzzzzzz_watch.sql, db/tests/99_zzzzzzzzzza_people.sql, db/tests/99_zzzzzzzzzzzz_mail_in.sql, src/features/mail-in/mail-in.test.ts, db/tests/99_zzzzzzzzzzc_payments_taken.sql, db/tests/99_zzzzzzzzzzd_accounts_joined.sql, db/tests/99_zzzzzzzzzze_public_routes.sql, db/tests/99_zzzzzzzzzzf_search_weeks.sql
- Asked: Nov 20 10:52, Nov 26, Nov 28 18:52
- Owner: "all of this gets done across ALL businesses" / "For [platform] builds, just copy the relevant code. Don't build from scratch."
- Rule: Every reference platform upgrade and fix (releases and hotfixes) is ported to PiggyBank by copying the reference platform code and its tests, changing only names, branding, words and data. Only the parts that fit PiggyBank (see the brand port map, the platform repo REQ-002). No reference platform name, data or car wording reaches a user here. The porting work is done, not only written up.
- Asked (added, recorded Dec 4 from the chat audit): Nov 12 and Nov 13
- Owner (Dec 4 audit): "I want you to use what you built with [the reference platform] to make everything better and to implement all the cool features that we've done with [the reference platform] that are relevant to each business, and not just copy [the reference platform]" / "Signals, leads. Just the building and layout of different pages. Usability. Speed. Security. The structure with the server and stuff. And way more." / "Yes, using the code from [the reference platform] is 100% okay." / "It should include all of the processes from start to finish that we have implemented with [the reference platform], such as the emails, SEO, Search Console, server, sign-ins, notifications, reviews, portals ... the self-healing stuff, the lead stuff, the games. The phone number stuff for salespeople. The integration with the phone software."
- Added Rule (Dec 4 audit): Port the reference platform features into every build, adapted, by copying code. Each build gets every relevant reference platform feature, copied from the reference platform code and adapted to the business (not a car rental clone). "Games" means public prize games for leads, not staff games. Keep a feature catalog per business.
- Done when: the latest reference platform release and every hotfix since have a ledger line in docs/port, each built here with its tests or struck with a one-line reason.
- Added Done when (Dec 4 audit): each repo has a catalog with each reference platform feature marked ported or not relevant, and the ported ones pass tests.

### REQ-004 SEO pages built from the reference platform SEO spec as the template
- Status: built; search engines see it after go-live
- Proof: src/lib/seo-grid/, docs/handoff/SEO_PAGES.md, docs/seo-grid.md
- Test: src/lib/seo-grid/grid.test.ts, crypto.test.ts; the SEO audit in tests/lint/smoke.mjs
- Asked: Nov 30 (after the usage reset); earlier: "billions" of pages for every platform site
- Owner: (recorded wording, Nov 30) give every [platform] business its own SEO page multipliers and per-page information, as thorough as [the reference platform] spec, using it as the base template; figure out the relevant multipliers and info for each business
- Rule: PiggyBank gets programmatic SEO pages with its own multipliers (card use case x country or city x crypto asset, plus guides) and per-page data sections as deep as the reference platform vehicle page spec: every service and synonym, every place in the enabled regions, real cited data only, charts and icons, a human-written paragraph on why each section matters, every offering of the business on every page, the design kit look. Bloat pages outside the market are not built. The exact number of pages to submit is reported before submission. SEO, AEO and GEO (FAQ blocks, llms.txt, schema) on every page.
- Asked (added, recorded Dec 4 from the chat audit): Nov 13, Nov 15 and Nov 30
- Owner (Dec 4 audit): "Make sure the SEO is really good across all of [platform] websites, even the platform one itself." / "Make a fuck ton of seo pages for each [platform] page, like billions" / "make sure every single seo page and every notification is setup for all of the other pages" / "make sure every single [platform] build has a relevant multiplier for the SEO pages for all sorts of different features and information built in for each build. ... Use what I gave you as a base template and add in as many multipliers just the same way that I did but for each other business."
- Added Rule (Dec 4 audit): SEO: very thorough pages and multipliers per business. Each business gets the reference platform SEO system (multipliers, page sections as thorough as the reference platform vehicle page spec, sitemaps, Search Console) and the full notification set.
- Done when: docs/handoff/SEO_PAGES.md lists the multipliers and sections mapped to the reference platform template, the pages are live and indexable with real data, the sitemaps are submitted in Search Console, and the exact page count was reported to the owner.
- Added Done when (Dec 4 audit): each repo lists its multipliers and page sections, pages exist, and a notification registry exists.

### REQ-005 An app launched on the App Store and Google Play, ranking high
- Status: in progress: the app is built, not in the stores (owner accounts, docs/apps/native-publish.md)
- Proof: apps/piggybank-native, .github/workflows/apps-native.yml
- Test: CI job `native` (types, API client tests, contract check)
- Asked: Nov 13, Nov 28 21:33, Dec 4
- Owner: "Don't forget that we want to launch apps for everything." (Nov 28) / "make sure we rank high on the app store when we launch." / "Yeah, you're supposed to launch that ... And you're supposed to be launching it for each [platform] business." (Dec 4)
- Rule: PiggyBank ships a real iOS and Android app (copied from the reference platform store app, not written from scratch, not a bare web wrapper), published under its own developer accounts (separate from the platform and the reference platform), with a full store listing (keywords, screenshots, review plan) built to rank high at launch. Push, deep links, camera and account deletion included.
- Asked (added, recorded Dec 4 from the chat audit): Nov 13
- Owner (Dec 4 audit): "Also all are going to be apps"
- Added Rule (Dec 4 audit): Every build is also an app. Each business ships an app as well as a website.
- Done when: the PiggyBank app is live on the App Store and Google Play with a full listing and opens every portal of the business.
- Added Done when (Dec 4 audit): each repo has an app build.

### REQ-006 Live, with every part of the setup working
- Status: blocked on the owner list in docs/handoff/GO_LIVE.md (server, domain, email account, bot token)
- Proof: docs/handoff/GO_LIVE.md
- Test: infra/tests/server.test.sh proves the server commands; the live site is checked by the deploy job
- Asked: Nov 24, Nov 28 19:39, Nov 30, Dec 1
- Owner: "Get everything live and get me to the final clicks for everything" (Nov 28) / "Work as fast as possible ... all [platform] builds live and functional" (Nov 24)
- Rule: PiggyBank is live with the full setup checklist (queue doc section 8): domain on Cloudflare (WAF, caching, crawler settings); its own server with CI, deploy and backups; subdomains; own database from migrations in GitHub; the server's own AI for chat and auto-replies (Gemini only for image generation); Google Workspace mailbox and aliases; Amazon SES with DKIM, SPF and DMARC for every email; its own support channels (Telegram first); not the platform line; the payment provider; Google Search Console and Bing; analytics with bot filtering and the visitor map. Every owner step is taken to his last click in the platform Chrome profile.
- Asked (added, recorded Dec 4 from the chat audit): Nov 30
- Owner (Dec 4 audit): "There's a lot you have to do for [platform] builds once they go live ... like Google Search Console setup and doing the QUO setup and the Amazon SES. And Cloudflare and the server. And the Google Workspace emails. And the aliases. And if Supabase is needed, then that too. And Gemini, if that's necessary. And putting an AI into the server for [platform]. And the subdomain stuff. And the payment processor."
- Added Rule (Dec 4 audit): Setup checklist when each build goes live. Each build has a go-live checklist covering every item named, done by Claude up to the owner's final clicks.
- Asked (added, recorded Dec 4 from the chat audit): Dec 1
- Owner (Dec 4 audit): "bring every single [platform] build live. and every component of them too. All integrations, all connections, and full tests."
- Added Rule (Dec 4 audit): Bring every platform build live, fully tested. After the reference platform work (owner, Nov 29: "do the reference platform for now and then we'll do the platform builds later once theyre live"), every build goes live with all integrations and full tests.
- Done when: the site answers from its own server through Cloudflare, every checklist item is checked live, full tests pass, and the laptop list shows only the final clicks.
- Added Done when (Dec 4 audit): each repo's checklist is complete with proof per item.
- Added Done when (Dec 4 audit): each site is live and its full test suite passes.

### REQ-007 Own branding everywhere; the owner's name never public
- Status: mostly done: name check and brand theme in place; the certificate for the inbox logo is an owner step
- Proof: emails/check.mjs, public/bimi.svg, src/lib/infra.test.ts (no other company named)
- Test: emails/check.mjs, src/lib/bimi.test.ts, the owner-name check in tests/lint/smoke.mjs
- Asked: Nov 20, Nov 29 04:11
- Owner: "It shouldn't be anywhere public at all. That's unacceptable." (owner name, Nov 29) / every email for a business is written in that business's own branding
- Rule: Every page and every email (transactional, marketing, staff, partner, hiring) is in PiggyBank's own branding, logo shown cleanly on every device (BIMI, Apple Branded Mail). The owner's name appears on no public page, structured data, sitemap, PDF or public repo.
- Done when: a check fails the build when the owner's name reaches a public page, and every email template renders in this brand's theme only.

### REQ-008 Shared staff tools from the reference platform: central inbox, hottest leads first, PDF signing, tips, call helper
- Status: done in the code; live when the brand has its own server. Lead dashboard (0063), one inbox (REQ-080), prize games, townhall and interviews inside the site were there. PDFs to sign (0142): upload a PDF, its places are found, up to 10 people fill in and sign, and everyone gets the signed PDF with its certificate. Support and Growth use it for their own desk, Admins for every desk, on the website and in the app; people sign in the browser from their email. Texts written on the site (0074) stay with Admins. Not for this brand: tips, call helper (no staff-delivered service, no phone line)
- Proof: db/migrations/0063, 0074, 0142_sign_docs.sql; src/server/sign-docs.ts, src/server/mobile-sign-docs.ts, src/app/staff/documents, src/app/sign/pdf; apps/piggybank-native/src/screens/staff/StaffDocuments.tsx, StaffDocumentsItem.tsx
- Test: db/tests/92_sign_docs.sql, 74_team_desk.sql, 99_lead_dashboard.sql; src/server/sign-docs.test.ts; tests/lint/smoke.mjs (upload, find, fill, two signatures, signed PDF)
- Asked: Nov 15, Nov 24, Nov 30, Dec 1
- Owner: "Same inbox in every [platform] build." (Dec 1) / leads hottest first, "Same for every [platform] build." (Nov 30) / PDF filler and signing, "Same tool in every [platform] build." (Nov 30) / tips "on [the reference platform] and across all [platform] builds" (Nov 15)
- Rule: PiggyBank gets, copied from the reference platform: one central inbox per staff portal for every channel (DMs, comments, email, texts, live chat, calls, voicemail), filtered by role; leads sorted by a heat score with the reason shown; the PDF filler that finds fields and collects e-signatures with a certificate; tips; the call helper pop-up with scripts, notes and signals; lead-capture prize games; townhall and interviews inside the site.
- Done when: each tool works in this build for a test person in every staff role it applies to.

### REQ-009 Growth: Growth operator role, backlinks, ChatGPT profile, social content calendar, holiday promos
- Status: built: the growth role, the backlink and listings tracker, the weekly logs of the business and ChatGPT profiles, the AI answers log and the holiday campaigns (0076), the content calendar with approval (0033, 0059). Open, with the owner: the social accounts are not connected and nobody claimed the ChatGPT profile, so neither is in use
- Proof: db/migrations/0076_growth_role_and_desk.sql (role_door, growth_link, growth_profile_log, holiday_key), 0033_social.sql, 0059_social_kit.sql, src/features/growth/ui.tsx, src/app/staff/social
- Test: db/tests/76_growth.sql, 33_social.sql, 35_social_growth.sql
- Asked: Nov 18, Nov 20, Nov 29, Nov 30, Dec 2
- Owner: "This will have to get done across all businesses." (backlinks, Nov 30) / Growth operator: "Roll it out to every [platform] business" (Nov 30) / "an auto-generated CONTENT CALENDAR per business, approved by staff before anything goes live" (Nov 20)
- Rule: PiggyBank gets a Growth operator portal (marketing, ads, SEO, backlinks, promos, campaigns, reviews), a repeatable backlink and listings tracker, a claimed ChatGPT business profile checked weekly, a monthly social content calendar per channel that staff approve before anything posts, and promos scheduled ahead of every holiday and event.
- Asked (added, recorded Dec 4 from the chat audit): Nov 16, Nov 17 and Nov 19
- Owner (Dec 4 audit): "Are all of the businesses, including [the reference platform], generating social media content automatically?" / "Connect all brands to Instagram and TikTok and WhatsApp and Facebook directly" / "Every page is auto generating social content in video, photo, and carousel formats with captions and auto replies and music and everything right?"
- Added Rule (Dec 4 audit): Social content and direct social connections for every brand. Each brand connects to its Instagram, TikTok, WhatsApp and Facebook and auto-generates video, photo and carousel posts with captions, music and auto replies (follow the source REQ-615 strategy rules).
- Asked (added, recorded Dec 4 from the chat audit): Dec 2
- Owner (Dec 4 audit): "Make sure that ChatGPT business profile is checked on a regular basis for each business and set up for each business."
- Added Rule (Dec 4 audit): ChatGPT business profile per business, checked regularly. Each business has a ChatGPT business profile that is set up and checked on a regular basis.
- Done when: the role, the tracker, the profile and the calendar exist and are in use.
- Added Done when (Dec 4 audit): each brand has the four connections live and a scheduled job proving posts in three formats.
- Added Done when (Dec 4 audit): each business has a profile and a weekly check log.

### REQ-010 Investor portal and self-healing site
- Status: done
- Proof: db/migrations/0038_investor_portal.sql, 0042_self_heal.sql, src/app/investor, src/app/admin/self-healing
- Test: db/tests/37_investor_portal.sql, 39_self_heal.sql, 99_self_heal_known_fix.sql
- Asked: Nov 24, Nov 25
- Owner: every business's investor portal holds its business plan, financial forecast, investor pitch deck, feature decks and a what's new feed (Nov 24) / the site heals itself from a database of fixes, not Claude on a schedule (Nov 25)
- Rule: PiggyBank has an investor portal with its plan, forecast, deck, feature decks and updates feed, and the reference platform self-heal (fix database matched to site health, errors and Search Console) is ported.
- Done when: the investor portal shows each document and the self-heal applies a known fix in a test.

### REQ-011 PiggyBank stays separate from the platform
- Status: done in code Dec 24: the hub route, its key and its server rules are removed; own accounts are the owner steps in GO_LIVE.md
- Proof: src/app has no /internal route; infra/ names no other host
- Test: src/lib/infra.test.ts (no hub, no other company)
- Asked: Nov 20, Nov 21
- Owner: "Do NOT mention PiggyBank on [platform] public site (its public address)" / PiggyBank must stay separate
- Rule: PiggyBank runs on its own server, with its own GitHub organisation, Cloudflare and store accounts; nothing shared with the platform builds; no link to any shared hub (owner, Dec 24: off the hub). It is never named on the platform's public site (platform REQ-006).
- Done when: no PiggyBank mention on the platform's public site, and no shared account or secret with the platform builds.

### REQ-012 Card processor: Stripe and Helcim are out
- Status: built; the live block explorer waits for its key
- Proof: db/migrations/0008, 0011, 0014
- Test: scripts/no-airwallex.test.mjs, db/tests/09_concierge.sql, 11_concierge_money.sql, 14_licensing.sql
- Asked: Nov 24, Nov 29
- Owner: all payments go through one processor, nothing on Stripe (Nov 24, after Stripe closed [the reference platform] account); Helcim declined (Nov 25)
- Rule: PiggyBank takes payments in crypto (USDT and USDC on the chains the owner lists) to its own wallets; no card processor and no Stripe (OPEN_QUESTIONS 2).
- Done when: payments run through the chosen provider in production, with webhooks, refunds and tests.

### REQ-013 The master spec and this file hold everything; nothing lives only in chat
- Status: in progress by its nature: each new instruction is added here before the work. The master spec is from Dec 24 and does not yet tell what came after
- Proof: docs/owner/master-spec.md, this file
- Test: src/lib/requirements.test.ts (each number once, each with a status, a proof, a test and a Done when). That no instruction is missing is checked by a person
- Asked: Nov 27, Dec 2
- Owner: "Nothing lives only in chat." / "Every instruction from this chat written into each repo's docs/owner/requirements.md ... committed and pushed." (Dec 2)
- Rule: Every new owner instruction for this business is added here (his words, date, Done when) before work starts, and docs/owner/master-spec.md is kept current.
- Asked (added, recorded Dec 4 from the chat audit): Dec 2
- Owner (Dec 4 audit): "I need an extremely, like, super thorough document, like a master spec doc about each business to be sent to it for reference as to memory."
- Added Rule (Dec 4 audit): A master spec per business. Each business has an extremely thorough master spec document, kept as its reference memory.
- Done when: every owner instruction about this business has a REQ here.
- Added Done when (Dec 4 audit): each business has a master spec in the shared Claude Code project.

### REQ-014 PiggyBank card platform rules
- Status: built on the test issuer; the live issuer client waits for the supplier's API
- Proof: db/migrations/0026 to 0036, src/integrations/issuer, src/features/card
- Test: db/tests/26_card.sql, 32_card_growth.sql, 33_social.sql, 35_social_growth.sql
- Asked: Nov 20 21:37 to 22:07
- Owner: "rewards on every dollar spent (redeemable) and card tiers" / "Piggybank needs to be posting on x as well as other socials" / "Blowfish is my supplier"
- Rule: Issuer adapter (supplier: Blowfish, also called Pufferfish) with a fake; tiers; points ledger; minimum redemption; no cash-out of points; no money back during a dispute; referral payout into the card within 2 weeks of the referred spend; Telegram bot; posts on X, Telegram, Meta and TikTok, organic and paid, each approved by staff (platform REQ-007).
- Done when: the platform runs against the fake issuer with tiers, points, redemption and the bot.

### REQ-015 Own build, own accounts, lowest priority
- Status: built; live waits on REQ-006
- Proof: docs/handoff/GO_LIVE.md
- Test: GAP
- Asked: Nov 2026
- Owner: piggybank.cards redone on a fully separate build, account and codebase; lowest priority / PiggyBank should also get the source-platform features, built later as its own separate build
- Rule: PiggyBank is built after the other platform builds, on its own server and accounts, with the source-platform features that fit a card business.
- Asked (added, recorded Dec 4 from the chat audit): Nov 12 and Nov 13
- Owner (Dec 4 audit): "Piggybank would have to be separate" / "You should build them for piggy bank as well. They'll have to get built later on into a separate thing."
- Added Rule (Dec 4 audit): Built too, as a separate setup. PiggyBank gets the ported features, built later, in its own separate setup.
- Done when: the separate build is live on its own server.
- Added Done when (Dec 4 audit): PiggyBank gets the ported features in its own separate setup.

### REQ-016 No KYC wording; legal check
- Status: copy check built; the lawyer's sign-off is an owner step
- Proof: tests/lint/copylint.mjs, the fact checks in db/migrations
- Test: tests/lint/copylint.mjs (in scripts/check.sh)
- Asked: Nov 20
- Owner: no KYC at all; copy never says KYC is required
- Rule: Site copy never says KYC is required. Before launch the lawyer confirms the card programme, the wording and the issuer's terms meet the rules that apply (Canadian anti-money-laundering rules and the issuer's own obligations).
- Done when: the lawyer's sign-off on the programme and copy is on file.

### REQ-017 Guide, academy and investor deck per business
- Status: done
- Proof: src/app/(site)/guide, src/app/staff/guide, src/app/staff/academy, src/app/admin/deck
- Test: npm run learn:check
- Asked: Nov 14 (recorded Dec 4 from the chat audit)
- Owner: "Make an academy and guide and investor deck for each of those businesses"
- Rule: Every business has its own guide, academy and investor deck, kept accurate per release.
- Done when: each repo has all three and a check that every guide button exists.

### REQ-018 Mobile text fits; What's new and Report a bug on every build
- Status: done
- Proof: src/features/whats-new, db/migrations/0047, 0054
- Test: tests/lint/smoke.mjs (What's new and Report a bug at 360 px)
- Asked: Nov 14 (recorded Dec 4 from the chat audit)
- Owner: "on mobile, there’s a bunch of things that don’t show up properly, like the what’s new and report a bug thing. The text is just going off on the sides. Make sure to implement all of these for all [platform] builds."
- Rule: Each build has the What's new and Report a bug features, with no text off the screen on phones.
- Done when: an e2e test at 360 px shows both with no overflow on each build.

### REQ-019 Accounting on the sites, no Xero
- Status: done
- Proof: db/migrations/0021_ledger.sql, src/app/admin/accounting
- Test: db/tests/21_ledger.sql, scripts/ledger-pkg.test.mjs
- Asked: Nov 16 (recorded Dec 4 from the chat audit)
- Owner: "Fuck xero, do the accounting locally on the sites."
- Rule: No Xero or QuickBooks link; each site keeps its own books.
- Done when: no Xero code in any repo; each site has a books page.

### REQ-020 AI agents per VA role, supervised
- Status: built, not in use: one agent for each staff role of this brand, supervised by its own Admins on the Agents page, not shared with the platform (REQ-011). Open: an Admin switches them on, and a real escalation is handled
- Proof: docs/agents, db/migrations/0066_role_agents.sql, 0124_agents_always_answer.sql (an unfinished item goes to a person), src/features/agents/AgentsPage.tsx
- Test: db/tests/66_role_agents.sql, 99_zzzz_agents_always.sql
- Asked: Nov 30 (recorded Dec 4 from the chat audit)
- Owner: "they should exist for every business. But for [platform] businesses, they can probably be shared, or they could be supervised by a [platform] master agent maybe, or something."
- Rule: After the builds, VA-role agents exist for the platform businesses, shared or under the platform master agent, supervised by an Admin or a full-time VA.
- Done when: the setup is chosen with the owner and a test escalation is handled.

### REQ-050 An agent for every staff role
- Status: built and tested, not in use: every agent is off until an Admin switches it on. Open: the keys on the server, the academies, the first supervised answer. Since Jan 2 a message the team asks for goes out (0145)
- Proof: docs/agents (the tools, the rules and one brief for each of support, growth, admin and super_admin); db/migrations/0066_role_agents.sql and 0085_growth_agent.sql; db/migrations/0094_agent_guards.sql (stricter rules) and 0102_agent_chat.sql (a chat is answered after about 2 minutes); src/app/api/agent/route.ts; src/features/agents/AgentsPage.tsx at /staff/agents and /admin/agents; apps/piggybank-native/src/screens/staff/StaffAgents.tsx
- Test: db/tests/66_role_agents.sql, 85_growth_agent.sql, 99_zzzzzzz_lead_answers.sql, 99_zzzzzzzz_agents_learn.sql, 99_zzzzzzzzzza_people.sql, src/features/agents/after.test.ts, tests/lint/smoke.mjs (the agents block)
- Asked: Dec 24 2026
- Owner: "Make sure you build the agents for every single type of staff, for every single build"
- Rule: one agent for each staff role of the database. It works through the same door as a person of that role, with a list of tools and nothing else; it previews every change; admin and super_admin agents only prepare. Money, cards, limits, access and settings are never a tool. Lost funds, a blocked card and fraud go to a person at once.
- Done when: merged, deployed, the keys made on the server, each academy passed, and the support agent has answered its first real question under supervision.

### REQ-021 Map every notification and email, then add the missing ones (platform REQ-030, REQ-035)
- Status: done in code: the registry, its check, and the staff alert rules by role, channel and quiet hours at /admin/alerts (since 0079). On the live site once this is deployed
- Proof: docs/notifications/registry.md, docs/notifications/map.json, db/migrations/0079_comms_status_terms.sql:390 (staff_alert_event, staff_alert_rule)
- Test: kit check-notification-registry (in scripts/check.sh), db/tests/46_notification_matrix.sql, 79_comms_status_terms.sql
- Asked: Dec 5 09:30 Toronto
- Owner: "Make sure all notifications and emails are mapped out for [platform] businesses"
- Rule: every event in this business has a registry entry (recipient, channel, template, wired in code). Each Verified gap is built with this business's branding and sender; Candidate gaps are checked against the code first. Email goes through Amazon SES only.
- Done when: the registry has no Candidate left, every Verified gap is built with a test, and a check fails a build that adds an event with no registry entry.

### REQ-085 Better home hero, games and animations (platform REQ-069)
- Id: added Dec 24 (this item had none)
- Status: built; deploy waits on REQ-006
- Proof: Jan 2 2027, played on a local build at 375 and 1440: the hero (src/features/site/hero, src/styles/public.css: the coin now falls whole into the slot), the glass pig to its prize and Right network to game over (src/features/play: a landed coin sinks with its points or bounces off, the board shows coins before the start, the rules stand beside it). Sound switch on both games. Pause animations is in the footer of every public page and works in the middle of a game (src/components/motion.tsx); before, only a signed-in cardholder had it and public pages ignored it. The app has the same games (apps/piggybank-native/src/screens/public)
- Test: src/features/play/lanes.test.ts, tests/lint/smoke.mjs; the prize is drawn by the database: db/tests/07_careers_games.sql
- Asked: Dec 5 14:27
- Owner: "The hero's on each [platform] brand can be more interesting and better laid out and the games can be better built and so can the animations"
- Rule: the home hero has this brand's own look and works on phone and desktop; games are original, smooth, with sound and a mute switch; animations use transform and opacity, never shift the layout and stop with prefers-reduced-motion and the Pause animations control (design kit and style guide). The prize is still drawn by the database.
- Done when: the hero, games and animations are on the default branch, checked on phone and desktop, with the suite green.
### REQ-086 SEO pages for every business to the extent of the reference platform
- Id: was a second REQ-021 until Dec 24; notes and commits before that call it REQ-021 (SEO)
- Status: built; deploy waits on REQ-006. Waits on the owner: Search Console and Bing Webmaster sign-in once the domain is live, and the sourced facts listed in Admin, SEO and facts
- Proof: docs/seo/gap-matrix.md (every page type, built or the reason it is not); /answers with ten questions (src/features/site/answers.ts); no page held back from search any more; every page told to Bing (db/migrations/0143_every_page_told.sql, src/lib/seo-grid/offer.ts)
- Test: src/features/site/offered.test.ts (no page held back), src/features/site/answers.test.ts, src/lib/seo-grid/offer.test.ts, db/tests/99_zzzzzzzzzz_every_page_told.sql; the SEO audit in tests/lint/smoke.mjs
- Asked: Dec 5 14:24
- Owner: "U haven't built all of the SEO pages for each business to the extent that we built them for [the reference platform], fix that"
- Rule: each brand gets every SEO page type the reference platform has that fits its business (place pages, service by place pages, entity pages, guides, comparisons, reviews, price pages, languages where the market needs them, sitemaps by family, structured data, internal links, Search Console sync, IndexNow, the quality gate and the copy lint), built from the brand's own real data, with its own branding. No invented facts: a missing fact leaves its sentence out. Page text comes only from the server's own model. No Vercel, no Workers AI, no paid AI API. Nothing from the reference platform or other brands appears in a brand's pages.
- Done when: the brand's gap matrix row shows every applicable page type built or an owner-input reason it is not, the brand's audit and tests pass, and the PR is merged.
### REQ-070 Coin grid: a page for every coin x reason x feature x place (platform REQ-080)
- Status: built; deploy waits on REQ-006
- Proof: src/lib/seo-grid/crypto.ts, routes /crypto, /crypto/[coin]/[[...rest]], /crypto-list/[letter]; kit crypto-coins (kit-v0.12.0)
- Test: src/lib/seo-grid/crypto.test.ts (grammar, counts, sampled pages for words, slots, banned wording, titles)
- Asked: Dec 6 05:51
- Owner: "[another brand] and Piggy Bank should have a lot of pages because they work literally anywhere. And there's a lot of different types of cryptocurrency, so it can get indexed. Like another multiplier could be all of the different types of cryptocurrency. And then another multiplier could be all the reasons why you might want, our service. So for [another brand], it's crypto marketing. And for Piggy Bank, it's non-KYC'd charge cards or debit cards or credit cards, whatever you want to call it. And then another multiplier is one of our features maybe, or information about us or something like that. I'm sure you can figure it out, but that has to have the most indexed pages out of all of them because those ones rely the most on just organic traffic."
- Rule: addresses /crypto/<coin>[/<reason>[/<feature>]][/in/<place>] with every coin of the shared list, 28 reasons, 4 features and every place; the sitemap lists only pages with no place, the rest is served on demand; a coin or place that fails the gate is noindex, follow. Copy never says a coin is supported, a merchant accepts the card, or states a fee, limit or rule; it never claims anonymity or legality.
- Done when: the grid is on the default branch and deployed, measured counts are reported, and the suite is green.

### REQ-071 No business has more than 5 billion SEO pages (platform REQ-084)
- Status: done in code; deploy waits on REQ-006
- Proof: src/lib/seo-grid/places.ts (inGrid, GRID_PLACES, placeBySlug, placeCount), counts in src/lib/seo-grid/crypto.test.ts
- Test: crypto.test.ts asserts the coin grid addressable count is between 3 and 5 billion; grid.test.ts asserts 3,000 to 3,500 served places
- Asked: Dec 6 07:48 Toronto (50 billion), 07:54 (1 billion), 07:55 (strategically), 08:14 (5 billion, supersedes 1 billion)
- Owner: "We need to reduce the SEO pages significantly. I think anything over the 50 billion range is too much. So let's cut it back." Then: "there's no point in having more than 1 billion pages per business". Then: "when you're doing these cuts, do it strategically." Then (08:14): "I think 1 billion pages is too little. Let's keep it at 5 billion pages. And make sure that you're not just wasting all the data that we have collected by having all of these pages. Just merge data, and all of this should actually just result in more thorough SEO pages rather than deleting all of that data and having a ton of thin pages. Compiling all this stuff should result in mega thorough, mega long pages."
- Folded (08:14 "merge data"): a coin page in a place also lists the nearby places that have no page of their own, instead of linking them to nothing.
- Rule (5B): every grid serves every country, the Canadian provinces, every Canadian city and the Canadian neighbourhoods with a census population (3,250 places); 10,746 coins x 141 x 3,251 = about 4.9B. Earlier cut rule follows.
- Rule: every coin, reason, feature and use stays (they are the searches); every grid serves every country (the owner statement: worldwide), the Canadian provinces and the 300 largest Canadian cities (565 places). 10,746 coins x 141 x 566 = 0.86B (was about 398B). Other places, including the 1,475 neighbourhoods that were reviewable, answer not found. The sitemaps list pages with no place only, so no sitemap URL is dropped.
- Done when: the count is measured under 5B, the suite passes, and it is deployed.

### REQ-072 Every removed page redirects once to its closest live page (platform REQ-101, source REQ-858)
- Status: built; deploy waits on REQ-006
- Proof: src/lib/seo-grid/retired.ts; redirect before notFound in src/features/seo/CryptoView.tsx (/crypto), CompareCoins.tsx (/compare/coins, /compare/networks), SeoPage.tsx (/spend, /top-up, /compare, /alternatives) and src/app/(site)/in/[place]/page.tsx (/in); kit 0.32.1 removed-pages
- Test: src/lib/seo-grid/retired.test.ts (a foreign city goes to its country, a small Canadian place to a served place, served and unknown slugs untouched, no chains)
- Asked: Dec 11 2026 (owner via the coordinator: "Make sure that's done every single time from now on")
- Owner: "Make sure that's done every single time from now on"
- Rule: a place the 5B cap cut (REQ-071: only the grid places are served) answers a permanent redirect (Next.js sends 308) to the same page on its nearest served place; redirected addresses are never in a sitemap (sitemaps list reviewed grid places only); no chains. Any later cut ships with its redirect.
- Done when: merged, deployed, and a cut place URL on live answers a permanent redirect.

### REQ-073 Fresh pages for Google's January 2027 core update (platform REQ-110, source REQ-1229)
- Status: built; deploy waits on REQ-006
- Proof: db/migrations/0061_content_freshness.sql (stale reason); db/migrations/0078_public_site.sql (pb.site_guide with the trigger that moves a date only when the words change, and content_dates in the daily sync); src/server/seo-grid.ts sitePages (Jan 2: guides and answers are inspected and dated too; before, no guide page was ever inspected); src/features/portal/SearchConsole.tsx (the reason in words)
- Test: db/tests/61_content_freshness.sql, db/tests/78_public_site.sql, db/tests/99_zzzzzzzzzz_every_page_told.sql (the whole path: an old guide with clicks is queued as stale)
- Asked: Dec 21 2026 (owner, via the coordinator: "Follow this everywhere", on a post about Google's January 2027 freshness update)
- Owner: "Follow this everywhere". A date is the day the facts changed, never a stamp; find old pages that still win clicks, fix what changed, answer the next question, then the date moves.
- Rule: a written page's date moves only when its content changes. A page with 3 or more clicks in 28 days and no content change for 180 days is queued for a rewrite with reason stale.
- Done when: a dated written-page table exists with the kit trigger and content_dates, merged, deployed, and Search Console in /staff lists a stale page with the reason "Still clicked, content not changed for 180 days".

### REQ-074 A cookie jar guessing game (platform REQ-111, source REQ-1250)
- Status: built; deploy waits on REQ-006
- Proof: src/features/play/PlayReveal.tsx, src/components/client.tsx (reveal), db/migrations/0062_cookie_jar_title.sql; kit 0.45.1 games/Jar
- Test: db/tests/07_careers_games.sql
- Asked: Dec 16 2026 (owner, relayed Dec 21)
- Owner: "Add in a game about guessing how many cookies are in the cookie jar, and add it to all [platform] businesses as well."
- Rule: the welcome prize is revealed by the cookie jar; the database still draws the prize from the prizes already set; no new discounts.
- Done when: deployed (blocked on the server) and /play shows the jar.

### REQ-075 Money in and card settlement: no payment is lost, doubled or priced wrong
- Status: done (PR 79, December 25; live when the brand has its own server)
- Proof: db/migrations/0068_money_safety.sql, 0081_topup_words.sql and 0084_review_fixes.sql; src/server/deposits.ts, src/server/card.ts
- Test: db/tests/68_money.sql, 81_topup_words.sql, 84_review_fixes.sql, src/integrations/funding, tests/lint/smoke.mjs
- Asked: Dec 24 2026
- Owner: "Brainstorm as many things that would make any of the builds better, and do very thorough testing on every single build, and then implement it. And do all of the ideas that I've previously noted, implement them all right now."
- Rule: one chain transaction may pay several people; a short tier payment is kept as balance; parts of a clearing, a forced clearing, a hold that settles lower, a refund with a chargeback, another currency and an old rate are each settled right; points follow the settled amount.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.

### REQ-076 Approvals, account access and concierge money
- Status: done (PR 79, December 25; live when the brand has its own server)
- Proof: db/migrations/0069_access_and_approvals.sql and 0084_review_fixes.sql; src/lib/auth/pow.ts; the PIN and recovery forms at /account/security
- Test: db/tests/69_access.sql, 84_review_fixes.sql, src/lib/auth/pow.test.ts, tests/lint/smoke.mjs
- Asked: Dec 24 2026
- Owner: "Brainstorm as many things that would make any of the builds better, and do very thorough testing on every single build, and then implement it. And do all of the ideas that I've previously noted, implement them all right now."
- Rule: two-person limits cannot be split or switched off by one Admin; an approver sees old and new values; settings have ranges; closing an account never strands money; sign-in links need a tap in the browser that asked; a person proves the PIN before changing email, password or Telegram.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.

### REQ-077 Its own server can be set up from an empty machine
- Status: done (PR 79, December 25; live when the brand has its own server)
- Proof: infra/, .github/workflows/ci.yml
- Test: infra/tests/server.test.sh (every step on an empty machine, in CI), infra/tests/crawl.test.sh
- Asked: Dec 24 2026
- Owner: "Brainstorm as many things that would make any of the builds better, and do very thorough testing on every single build, and then implement it. And do all of the ideas that I've previously noted, implement them all right now."
- Rule: bootstrap, database, migrations, backup, restore, staging and deploy run as written in docs/handoff/GO_LIVE.md; CI proves the real commands; the server login has only the listed database functions; no link to any other company system.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.

### REQ-078 Cardholder web account: no overlapping text, every button answers
- Status: done (PR 79, December 25; live when the brand has its own server)
- Proof: src/app/account; db/migrations/0070_account_fixes.sql, 0071_account_features.sql
- Test: db/tests/70_account_fixes.sql, 71_account_features.sql, tests/lint/account-smoke.mjs, layout-audit.mjs, tests/lint/smoke.mjs
- Asked: Dec 24 2026
- Owner: "There's a lot of stuff that still looks like it's buggy and has text overlapping. I want very thorough testing of every single business's builds, apps, websites, everything."
- Rule: every page reads well at 320, 375, 768 and 1440; every action shows its result; support cases, lost card, quotes, statements, subscriptions, security centre and first steps work end to end.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.

### REQ-079 Telegram bot and Mini App
- Status: done (PR 79, December 25; live when the brand has its own server)
- Proof: src/features/card/bot.ts; db/migrations/0072_bot_fixes.sql, 0073_bot_mini_app.sql and 0084_review_fixes.sql
- Test: db/tests/72_bot.sql, 73_bot_mini_app.sql, 84_review_fixes.sql, tests/lint/bot-life.mjs
- Asked: Dec 24 2026
- Owner: "Brainstorm as many things that would make any of the builds better, and do very thorough testing on every single build, and then implement it. And do all of the ideas that I've previously noted, implement them all right now."
- Rule: every command answers, bad input gets a clear reply, card numbers sent by people are masked, money actions have two steps, buttons open the right page signed in, and the account opens inside Telegram.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.

### REQ-080 Team portals: one work list, one inbox, no broken pages
- Status: done (PR 79, December 25; live when the brand has its own server)
- Proof: src/app/staff, src/app/admin; db/migrations/0074_team_desk.sql, 0075_learn_content.sql
- Test: db/tests/74_team_desk.sql, tests/lint/portal-crawl.mjs, layout-audit.mjs, tests/lint/smoke.mjs
- Asked: Dec 24 2026
- Owner: "There's a lot of stuff that still looks like it's buggy and has text overlapping. I want very thorough testing of every single business's builds, apps, websites, everything."
- Rule: Today is one ordered list; one inbox for every channel; every page works for its role on a phone; approvals show what changes; accidental money actions ask first.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.

### REQ-081 Growth desk, books and profit
- Status: done (PR 79, December 25; live when the brand has its own server)
- Proof: src/app/staff/growth, src/features/growth; db/migrations/0076_growth_role_and_desk.sql, 0077_books_profit_licensing_social.sql, 0085_growth_agent.sql; the Growth tabs of the phone app (apps/piggybank-native/src/growthRole.ts)
- Test: db/tests/76_growth.sql, 77_books.sql, 85_growth_agent.sql, apps/piggybank-native/src/staff.test.ts, tests/lint/smoke.mjs
- Asked: Dec 24 2026
- Owner: "Brainstorm as many things that would make any of the builds better, and do very thorough testing on every single build, and then implement it. And do all of the ideas that I've previously noted, implement them all right now."
- Rule: a growth role; backlinks and listings tracker; holiday campaigns planned ahead; weekly profile check; the books include the card business in the right currency; profit for each cardholder; licensing screens; visitor countries.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.

### REQ-082 Public website: better hero, real fees, tiers and calculators
- Status: done (PR 79, December 25; live when the brand has its own server)
- Proof: src/app/(site); db/migrations/0078_public_site.sql
- Test: db/tests/78_public_site.sql, tests/lint/copylint.mjs, layout-audit.mjs, tests/lint/smoke.mjs
- Asked: Dec 24 2026
- Owner: "Brainstorm as many things that would make any of the builds better, and do very thorough testing on every single build, and then implement it. And do all of the ideas that I've previously noted, implement them all right now."
- Rule: the fee, tiers, points and concierge offer are shown on the pages people read first; menu, search, chat, comparison and coin pages lead somewhere useful; nothing is hidden on a phone. Pages for places under full sanctions do not offer the card.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.

### REQ-083 Emails, status, terms and transparency
- Status: done (PR 79, December 25; live when the brand has its own server)
- Proof: emails/, src/app/(site)/status; db/migrations/0079_comms_status_terms.sql, 0080_account_deletion.sql, 0082_one_brand.sql and 0084_review_fixes.sql
- Test: db/tests/79_comms_status_terms.sql, 80_account_deletion.sql, 84_review_fixes.sql, emails/check.mjs, tests/lint/smoke.mjs
- Asked: Dec 24 2026
- Owner: "Brainstorm as many things that would make any of the builds better, and do very thorough testing on every single build, and then implement it. And do all of the ideas that I've previously noted, implement them all right now."
- Rule: every event that matters to a person has an email or a notice in this brand; cardholder terms, points terms, freeze policy, support promise and account deletion are public; status and transparency show only true, measured facts.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.

### REQ-084 Phone app: fixed, native and ready for the stores
- Status: done in the code and seen on real Simulators (iPhone, iPad, iPhone Duo open and folded; pictures of Jan 1 and 2 2027 looked at one by one, a photo sent from the phone counted on the server); in the stores after the owner's accounts (docs/handoff/GO_LIVE.md 16)
- Proof: apps/piggybank-native (parity.json lists every page and its screen), src/server/mobile*.ts
- Test: apps/piggybank-native/src/*.test.ts, src/server/mobile-account.test.ts, the render checks (apps/piggybank-native/scripts/render) at phone, iPad and every iPhone Duo size, .github/workflows/app-opens.yml (the app starts and every screen opens, on every pull request that changes it), kit native-parity-check, native-words-check and native-app-check
- Asked: Dec 24 2026
- Owner: "There's a lot of stuff that still looks like it's buggy and has text overlapping. I want very thorough testing of every single business's builds, apps, websites, everything."
- Rule: every link, tab, alert, sheet and sign-in works; safe areas and keyboard are respected; it works offline; every website page has its screen; the store folder is complete up to the accounts.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.

### REQ-087 Widgets, the Dynamic Island and alerts that open their page (platform REQ-120)
- Status: done in the code and seen on real Simulators (iPhone, iPad, iPhone Duo open and folded; pictures of Jan 1 and 2 2027 looked at one by one, a photo sent from the phone counted on the server); in the stores after the owner's accounts (docs/handoff/GO_LIVE.md 16)
- Proof: db/migrations/0093_glance.sql, src/server/glance-view.ts, apps/piggybank-native/src/glance.ts and src/widgets, docs/notifications/map.json
- Test: db/tests/93_glance.sql, apps/piggybank-native/src/glance.test.ts, the notification map check in scripts/check.sh
- Asked: Dec 24 2026
- Owner: "Make sure that every single app is working for iPhone Duo, by the way, because a lot of people filter apps that are optimized for iPhone Duo and they download it simply because of it."
- Rule: what shows outside the app never holds a name, amount, address, coin, phone number or email; a phone that changes hands loses what the last person had on it.
- Done when: seen on the iPhone, iPhone Duo and iPad Simulators.

### REQ-088 A greeting on every holiday, with a small gift (platform REQ-132)
- Status: in progress (built and off; points go only to people known to be in a country an Admin allows, Canada at first; the one step left: after go-live an Admin enters the postal address and switches it on)
- Proof: db/migrations/0108_holiday_greetings.sql, db/migrations/0141_greeting_places.sql, src/server/mail.ts queueGreeting, src/server/jobs.ts sendGreetings, src/features/growth/greetings.tsx, the Holiday greetings of the phone app (apps/piggybank-native/src/screens/admin/AdminCampaigns.tsx)
- Test: db/tests/99_holiday_greetings.sql (allowed, not allowed, not known, twice, a day of remembrance), src/features/growth/greetings.test.ts, emails/check.mjs
- Asked: Dec 25 2026
- Owner: "Send an email blast on every holiday that says Merry Christmas or Happy New Year, stuff like that, and offers them a small discount, as well as points on their profile." / "Implement that across all businesses and for all holidays."
- Rule: one greeting a person and holiday, on the day, only to cardholders who agreed to news; never without the postal address and an unsubscribe link. Points go once, only to someone who uses the card, and never count toward a tier or keep old points longer. No code: a promo code here has no limit in dollars and no limit of one use for each person. A day of remembrance has the words only. Points only where the person's country is known from a card shipment or the sign-ins of the last 90 days and is on the Admin's list; everybody else gets words that never name points.
- Done when: greetings are on, the first holiday went out once to each person who agreed, and the points show on their points page.

### REQ-089 Every page is offered to search (platform REQ-112)
- Status: done in code; live with the next release of this site
- Proof: src/lib/seo-grid/parts.ts, src/app/sitemaps/[file]/route.ts, db/migrations/0117_every_page_offered.sql
- Test: src/lib/seo-grid/retired.test.ts (every file, every address answers, under 5 billion), db/tests/06_seo.sql, tests/lint/smoke.mjs part 3 (random addresses of every file)
- Asked: Dec 26 2026
- Owner: "Make sure [another brand] is offering every single page, then use the same rules for the other [...] builds."
- Rule: a page that answers says index and is in one sitemap file; nothing is held back for few facts, a small place or a far one. Out: what is switched off, private pages, synonyms (one redirect) and places where the card is not offered. This replaces the gate parts of REQ-070 and REQ-071; the 5 billion cap stays.
- Done when: random addresses from every kind of sitemap file on the live site answer 200, say index and name themselves.

### REQ-090 The changes of December 26, and the investigations behind them
- Status: done in the code and seen on real Simulators (iPhone, iPad, iPhone Duo open and folded; pictures of Jan 1 and 2 2027 looked at one by one, a photo sent from the phone counted on the server); in the stores after the owner's accounts (docs/handoff/GO_LIVE.md 16)
- Proof: db/migrations/0120_waiting_and_late_messages.sql, src/server/page-watch.ts, src/server/mail-limits.ts, src/server/send-outcome.ts, infra/lib/backup.sh (backup_second), db/migrations/0122_reply_reach.sql
- Test: db/tests/99_zzz_waiting_and_late.sql, db/tests/99_zzz_reply_reach.sql, src/server/page-faults.test.ts, src/server/mail-limits.test.ts, src/server/mobile-push.test.ts, infra/tests/server.test.sh
- Asked: Dec 26 2026
- Owner: "don't just do the edits, do the work that you did that helped you find those edits as well."
- Rule: a person who waits for an answer is never forgotten; an email or alert is not sent once its time is over; a person can be marked "only a person writes to them"; a job says what failed and when it last did something; what can wait makes no sound; a page with a script that is not ours raises an alert; the backups are with two companies.
- Done when: merged with the suite green, and every page of the site and the app was looked at in every width and on every device.

### REQ-091 The website and the app are the same, for every role
- Status: done in the code and seen on real Simulators (iPhone, iPad, iPhone Duo open and folded; pictures of Jan 1 and 2 2027 looked at one by one, a photo sent from the phone counted on the server); in the stores after the owner's accounts (docs/handoff/GO_LIVE.md 16)
- Proof: docs/changes/2026-12-26-0128_right_person_right_count.md, db/migrations/0128_right_person_right_count.sql, apps/piggybank-native/parity.json (three pages without a screen, each with its reason)
- Test: db/tests/99_zzzzz_right_person.sql, apps/piggybank-native/src/desk.test.ts, apps/piggybank-native/src/countries.test.ts, src/lib/dates.test.ts, tests/lint/smoke.mjs
- Asked: Dec 24 and 26 2026
- Owner: "You need to bring every single website and app to 100% completion so that it can show up on newspapers [...] It should be the best version of itself, not just an MVP." and "I want very thorough testing of every single business's builds, apps, websites, everything."
- Rule: every page is opened on the website and in the app side by side at phone width, and what one offers the other offers too, in the same words. A button that can never work for a person is not shown to that person.
- Done when: every page of every role was compared, every kind of button was pressed once by each role, the faults are fixed, and the new screens were seen on an iPhone, an iPad and an iPhone Duo.

### REQ-092 The last website-only parts, in the app
- Status: done in the code and seen on real Simulators (iPhone, iPad, iPhone Duo open and folded; pictures of Jan 1 and 2 2027 looked at one by one, a photo sent from the phone counted on the server); in the stores after the owner's accounts (docs/handoff/GO_LIVE.md 16)
- Proof: apps/piggybank-native/src/view.ts, apps/piggybank-native/src/ui/pick.tsx, apps/piggybank-native/src/screens/staff/LeadDashboard.tsx, src/server/mobile-staff.ts
- Test: apps/piggybank-native/src/view.test.ts, tests/lint/smoke.mjs
- Asked: Dec 24 2026
- Owner: "You need to bring every single website and app to 100% completion [...] It should be the best version of itself, not just an MVP."
- Rule: the app has what REQ-091 found on the website only: the Leads dashboard for Admins, one action on several rows (leads, to-dos, posts to approve), a cardholder's account read only for an Admin, and the other files of a post. A read-only view changes nothing: the database makes its session read only, the server refuses each write, and the app shows no button that would change something. Its answers are never kept on the phone.
- Done when: each part was used in the app against a test copy of the site, by each role that has it, and seen on an iPhone, an iPad and an iPhone Duo.

### REQ-093 The app uses the whole screen of an iPhone Duo, its titles stand whole, and a day is the day in Toronto
- Status: done in the code and seen on real Simulators (iPhone, iPad, iPhone Duo open and folded; pictures of Jan 1 and 2 2027 looked at one by one, a photo sent from the phone counted on the server); in the stores after the owner's accounts (docs/handoff/GO_LIVE.md 16)
- Proof: docs/changes/2027-01-01-duo-half-bar-days.md, docs/changes/2027-01-01-app-dates-tab-top.md, docs/changes/2027-01-01-app-typing-and-folds.md, apps/piggybank-native/src/ui/frame.ts, apps/piggybank-native/src/bar-map.ts, src/lib/dates.ts
- Test: apps/piggybank-native/src/layout.test.ts, apps/piggybank-native/src/bar-map.test.ts, apps/piggybank-native/src/sim.test.ts, apps/piggybank-native/src/desk.test.ts, apps/piggybank-native/src/dates.test.ts, src/lib/dates.test.ts
- Asked: Dec 24 and 31 2026
- Owner: "These apps shouldn't be spotted by me. Sorry, these bugs in the app. I mean, you should be spotting them out yourself. So please do a thorough audit to actually emulate and simulate all the app builds and website builds in iPhone Duo, iPad, regular iPhone" and "Don't just fix it temporarily or for now. I want a permanent fix so that these things never happen again."
- Rule: side by side, two pages fill the window to its edge. On a phone and in half a window at most three round buttons stand in the bar, the rest is in its menu, so a title is read whole. No day is cut out of a moment's text: after 7 p.m. that is tomorrow.
- Done when: the 607 pictures of Dec 26 were looked at, every fault they show is fixed with a test, and the open and the folded iPhone Duo, typing and one sent photo are seen right in new pictures.

### REQ-094 A repair that switched itself off comes back, and no To do waits for something that is over
- Status: done
- Proof: db/migrations/0138_heal_back_on.sql, docs/changes/2027-01-02-0138_heal_back_on.md
- Test: db/tests/99_zzzzzzzzz_heal_back_on.sql
- Asked: Jan 1 2027, 9:05 and 9:35 p.m. Toronto
- Owner: "Have you gone through all of the error alerts and alerts that state that something couldn't get done properly and made sure to fix those issues permanently so that it doesn't happen again?" and "Make sure all of the changes that have now been done are being applied to everything, and make sure all of the bug reports are completed."
- Rule: a repair that switched itself off is tried again after seven days and its To do closes; what an Admin switched off stays off. Failures count for 24 hours. A To do about a month ends with the month.
- Done when: the database test passes for all four.

### REQ-095 One conversation for each person, slow pages are found, a failed job stays visible
- Status: done in the code; live when the brand has its own server
- Proof: db/migrations/0151_one_person.sql, docs/changes/2027-01-02-0151_one_person.md, db/migrations/0144_watch.sql (slow pages, failed jobs), src/app/staff/inbox/page.tsx, src/features/portal/History.tsx, apps/piggybank-native/src/screens/staff/desk.tsx
- Test: db/tests/99_zzzzzzzzzzzzz_one_person.sql, db/tests/99_zzzzzzzzzz_watch.sql, apps/piggybank-native/src/desk.test.ts, tests/lint/smoke.mjs
- Asked: Jan 2 2027
- Owner: "make sure that all the changes are being applied to the rest of the builds" and "I want a permanent fix"
- Rule: one person is one conversation over every channel. What somebody typed is only a suggestion until a person of the team says yes, and that can be undone. No page and no job fails quietly.
- Done when: it is live, and the team answers a person who wrote in two places from one row.
