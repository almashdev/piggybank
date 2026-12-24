# Owner requirements (PiggyBank): standing rules

Every item below is a standing rule from the owner for PiggyBank. It stays in force until the owner removes or changes it. Each item has an ID (REQ-###), a status (done, in progress, not started), the owner's own words (short quote, or recorded wording where the exact words were not kept), the date first asked, the rule, a Proof line, a Test line and a "Done when" line. Rules for every Almash business are also in almashdev/almash docs/owner/requirements.md. Created Dec 4, 2026 from the chat, memory and the queue doc.

How to use this file:
- Read it before any work in this repo.
- Add any new owner instruction here BEFORE work on it starts, with his words, the date and a Done when line. Update status, Proof and Test in the same commit as the work.
- Every helper brief quotes the relevant items verbatim. Commit messages name the REQ ids.
- "done" needs a Proof and a Test; `Test: GAP` records a missing test.

## 1. PiggyBank

### REQ-001 Port the CarmaCars Nov 28 hotfixes
- Status: done except the design kit guard (waits on the source: it is not on the source main branch yet)
- Proof: the checklist below, each item with its file and line (checked on the code Dec 20, platform REQ-033)
- Test: src/app/portal-css.test.ts:5 and :12, src/lib/sitemap-guard.test.ts, src/lib/infra.test.ts:8 and :24, db/tests/36_definer_search_path.sql, db/tests/47_crash_todo_race.sql
- Asked: Nov 28 14:01
- Owner: "Apply every single one of these changes to the Almash builds as well, and make sure you haven't left any changes hanging."
- Rule: Each applicable CarmaCars Nov 28 hotfix is built here by copying its code, or struck with a one-line reason (platform REQ-033).
- Checklist (each: source commit, what, proof or reason):
  - [~] 411ae7e7 settings cache: STRUCK. Settings are read from pb.setting directly (db/migrations/0001_foundation.sql:197, app._setting_on); no cached settings row to clear.
  - [x] 411ae7e7 mask SQL values in logs. Proof: infra/mask-sql-errors.sed, infra/lib/migrate.sh:108 (deploy migrations), scripts/test-db.sh:13 (the database suite in CI, added Dec 20). Test: src/lib/infra.test.ts:8 'sql errors in the deploy log'.
  - [x] ddfd7354 a raised To do gives way on its key. Every job-raised To do already inserts with on conflict do nothing (for example db/migrations/0028_card_ops.sql:143); the one that did not, the crash To do of app.site_error_log, now gives way on todo_open_dedupe (db/migrations/0058_crash_todo_race.sql:18). Test: db/tests/47_crash_todo_race.sql.
  - [x] ddfd7354 live refresh on an error panel. Proof: src/components/client.tsx:83 (no refresh while [data-testid="error-panel"] is shown), src/lib/client-error/Recover.tsx:31 (the panel carries it; src/app/error.tsx:7 uses it). Test: src/app/portal-css.test.ts:12.
  - [x] ddfd7354 deploy SES line. Proof: infra/lib/deploy.sh:108 (ses_report: SES on or off, names a missing key, never a value; marketing through Resend), called at infra/lib/deploy.sh:185. Test: src/lib/infra.test.ts:24.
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

### REQ-002 Own server and infrastructure like CarmaCars
- Status: not started
- Proof: docs/handoff/OWNER_STEPS.md
- Test: GAP
- Asked: Nov 20, Nov 21, Nov 28
- Owner: "You also have to find me a server to buy for piggy bank as well as Almash" / "No supabase or vercel" (Nov 28)
- Rule: PiggyBank runs on its own server with the CarmaCars-style stack (Cloudflare, Postgres from migrations, Amazon SES, Resend for marketing), no Vercel and no Supabase cloud.
- Done when: piggybank.cards answers from its own server through Cloudflare.

### REQ-003 Every CarmaCars upgrade and fix is ported here by copying the code
- Status: in progress
- Proof: docs/almash-port (ledger); the Nov 28 port is the item above
- Test: GAP
- Asked: Nov 20 10:52, Nov 26, Nov 28 18:52
- Owner: "all of this gets done across ALL businesses" / "For the Almash builds, just copy the relevant code. Don't build from scratch."
- Rule: Every CarmaCars upgrade and fix (releases and hotfixes) is ported to PiggyBank by copying the CarmaCars code and its tests, changing only names, branding, words and data. Only the parts that fit PiggyBank (see the brand port map, platform repo almashdev/almash REQ-002). No CarmaCars name, data or car wording reaches a user here. The porting work is done, not only written up.
- Asked (added, recorded Dec 4 from the chat audit): Nov 12 and Nov 13
- Owner (Dec 4 audit): "I want you to use what you built with Karma Cars to make everything better and to implement all the cool features that we've done with Karma Cars that are relevant to each business, and not just copy Karma Cars" / "Signals, leads. Just the building and layout of different pages. Usability. Speed. Security. The structure with the server and stuff. And way more." / "Yes, using the code from carmacars is 100% okay." / "It should include all of the processes from start to finish that we have implemented with karmacars.ca, such as the emails, SEO, Search Console, server, sign-ins, notifications, reviews, portals ... the self-healing stuff, the lead stuff, the games. The phone number stuff for salespeople. The integration with the phone software."
- Added Rule (Dec 4 audit): Port CarmaCars features into every build, adapted, by copying code. Each build gets every relevant CarmaCars feature, copied from the CarmaCars code and adapted to the business (not a car rental clone). "Games" means public prize games for leads, not staff games. Keep a feature catalog per business.
- Done when: the latest CarmaCars release and every hotfix since have a ledger line in docs/almash-port, each built here with its tests or struck with a one-line reason.
- Added Done when (Dec 4 audit): each repo has a catalog with each CarmaCars feature marked ported or not relevant, and the ported ones pass tests.

### REQ-004 SEO pages built from the CarmaCars SEO spec as the template
- Status: not started
- Proof: docs/handoff/SEO_PAGES.md (plan before Nov 30; to be redone against the template)
- Test: GAP
- Asked: Nov 30 (after the usage reset); earlier: "billions" of pages for every Almash site
- Owner: (recorded wording, Nov 30) give every Almash business its own SEO page multipliers and per-page information, as thorough as the CarmaCars spec, using it as the base template; figure out the relevant multipliers and info for each business
- Rule: PiggyBank gets programmatic SEO pages with its own multipliers (card use case x country or city x crypto asset, plus guides) and per-page data sections as deep as the CarmaCars vehicle page spec: every service and synonym, every place in the enabled regions, real cited data only, charts and icons, a human-written paragraph on why each section matters, every offering of the business on every page, the design kit look. Bloat pages outside the market are not built. The exact number of pages to submit is reported before submission. SEO, AEO and GEO (FAQ blocks, llms.txt, schema) on every page.
- Asked (added, recorded Dec 4 from the chat audit): Nov 13, Nov 15 and Nov 30
- Owner (Dec 4 audit): "Make sure the SEO is really good across all of the Almash websites, even the almash one itself." / "Make a fuck ton of seo pages for each Almash page, like billions" / "make sure every single seo page and every notification is setup for all of the other pages" / "make sure every single Almash build has a relevant multiplier for the SEO pages for all sorts of different features and information built in for each build. ... Use what I gave you as a base template and add in as many multipliers just the same way that I did but for each other business."
- Added Rule (Dec 4 audit): SEO: very thorough pages and multipliers per business. Each business gets the CarmaCars SEO system (multipliers, page sections as thorough as the CarmaCars vehicle page spec, sitemaps, Search Console) and the full notification set.
- Done when: docs/handoff/SEO_PAGES.md lists the multipliers and sections mapped to the CarmaCars template, the pages are live and indexable with real data, the sitemaps are submitted in Search Console, and the exact page count was reported to the owner.
- Added Done when (Dec 4 audit): each repo lists its multipliers and page sections, pages exist, and a notification registry exists.

### REQ-005 An app launched on the App Store and Google Play, ranking high
- Status: not started
- Proof: apps/ (store shell, if present); docs/apps
- Test: GAP
- Asked: Nov 13, Nov 28 21:33, Dec 4
- Owner: "Don't forget that we want to launch apps for everything." (Nov 28) / "make sure we rank high on the app store when we launch." / "Yeah, you're supposed to launch that ... And you're supposed to be launching it for each Almash business." (Dec 4)
- Rule: PiggyBank ships a real iOS and Android app (copied from the CarmaCars store app, not written from scratch, not a bare web wrapper), published under its own developer accounts (separate from Almash and CarmaCars), with a full store listing (keywords, screenshots, review plan) built to rank high at launch. Push, deep links, camera and account deletion included.
- Asked (added, recorded Dec 4 from the chat audit): Nov 13
- Owner (Dec 4 audit): "Also all are going to be apps"
- Added Rule (Dec 4 audit): Every build is also an app. Each business ships an app as well as a website.
- Done when: the PiggyBank app is live on the App Store and Google Play with a full listing and opens every portal of the business.
- Added Done when (Dec 4 audit): each repo has an app build.

### REQ-006 Live, with every part of the setup working
- Status: not started
- Proof: docs/handoff/GO_LIVE.md, docs/handoff/OWNER_STEPS.md
- Test: GAP
- Asked: Nov 24, Nov 28 19:39, Nov 30, Dec 1
- Owner: "Get everything live and get me to the final clicks for everything" (Nov 28) / "Work as fast as possible ... all Almash builds live and functional" (Nov 24)
- Rule: PiggyBank is live with the full Almash setup checklist (queue doc section 8): domain on Cloudflare (WAF, caching, crawler settings); the Almash server with CI, deploy and backups; subdomains; own database from migrations in GitHub; the server's own AI for chat and auto-replies (Gemini only for image generation); Google Workspace mailbox and aliases; Amazon SES with DKIM, SPF and DMARC (Resend for marketing only); its own support channels (Telegram first); not the Almash line; the payment provider; Google Search Console and Bing; analytics with bot filtering and the visitor map. Every owner step is taken to his last click in the Almash Chrome profile.
- Asked (added, recorded Dec 4 from the chat audit): Nov 30
- Owner (Dec 4 audit): "There's a lot you have to do for the Almash builds once they go live ... like Google Search Console setup and doing the QUO setup and the Amazon SES. And Cloudflare and the server. And the Google Workspace emails. And the aliases. And if Supabase is needed, then that too. And Gemini, if that's necessary. And putting an AI into the server for Almash. And the subdomain stuff. And the payment processor."
- Added Rule (Dec 4 audit): Setup checklist when each build goes live. Each build has a go-live checklist covering every item named, done by Claude up to the owner's final clicks.
- Asked (added, recorded Dec 4 from the chat audit): Dec 1
- Owner (Dec 4 audit): "bring every single Almash build live. and every component of them too. All integrations, all connections, and full tests."
- Added Rule (Dec 4 audit): Bring every Almash build live, fully tested. After the CarmaCars work (owner, Nov 29: "do carmacars for now and then we'll do almash builds later once theyre live"), every build goes live with all integrations and full tests.
- Done when: the site answers from the Almash server through Cloudflare, every checklist item is checked live, full tests pass, and the laptop list shows only the final clicks.
- Added Done when (Dec 4 audit): each repo's checklist is complete with proof per item.
- Added Done when (Dec 4 audit): each site is live and its full test suite passes.

### REQ-007 Own branding everywhere; the owner's name never public
- Status: in progress
- Proof: email theme in emails/ (if present); public repo hygiene in CLAUDE.md
- Test: GAP
- Asked: Nov 20, Nov 29 04:11
- Owner: "It shouldn't be anywhere public at all. That's unacceptable." (owner name, Nov 29) / every email for a business is written in that business's own branding
- Rule: Every page and every email (transactional, marketing, staff, partner, hiring) is in PiggyBank's own branding, logo shown cleanly on every device (BIMI, Apple Branded Mail). The owner's name appears on no public page, structured data, sitemap, PDF or public repo.
- Done when: a check fails the build when the owner's name reaches a public page, and every email template renders in this brand's theme only.

### REQ-008 Shared staff tools from CarmaCars: central inbox, hottest leads first, PDF signing, tips, call helper
- Status: not started
- Proof: none yet
- Test: GAP
- Asked: Nov 15, Nov 24, Nov 30, Dec 1
- Owner: "Same inbox in every Almash build." (Dec 1) / leads hottest first, "Same for every Almash build." (Nov 30) / PDF filler and signing, "Same tool in every Almash build." (Nov 30) / tips "on CarmaCars and across all Almash builds" (Nov 15)
- Rule: PiggyBank gets, copied from CarmaCars: one central inbox per staff portal for every channel (DMs, comments, email, texts, live chat, calls, voicemail), filtered by role; leads sorted by a heat score with the reason shown; the PDF filler that finds fields and collects e-signatures with a certificate; tips; the call helper pop-up with scripts, notes and signals; lead-capture prize games; townhall and interviews inside the site.
- Done when: each tool works in this build for a test person in every staff role it applies to.

### REQ-009 Growth: Growth operator role, backlinks, ChatGPT profile, social content calendar, holiday promos
- Status: not started
- Proof: none yet
- Test: GAP
- Asked: Nov 18, Nov 20, Nov 29, Nov 30, Dec 2
- Owner: "This will have to get done across all businesses." (backlinks, Nov 30) / Growth operator: "Roll it out to every Almash business" (Nov 30) / "an auto-generated CONTENT CALENDAR per business, approved by staff before anything goes live" (Nov 20)
- Rule: PiggyBank gets a Growth operator portal (marketing, ads, SEO, backlinks, promos, campaigns, reviews), a repeatable backlink and listings tracker, a claimed ChatGPT business profile checked weekly, a monthly social content calendar per channel that staff approve before anything posts, and promos scheduled ahead of every holiday and event.
- Asked (added, recorded Dec 4 from the chat audit): Nov 16, Nov 17 and Nov 19
- Owner (Dec 4 audit): "Are all of the businesses, including Karma Cars, generating social media content automatically?" / "Connect all brands to Instagram and TikTok and WhatsApp and Facebook directly" / "Every page is auto generating social content in video, photo, and carousel formats with captions and auto replies and music and everything right?"
- Added Rule (Dec 4 audit): Social content and direct social connections for every brand. Each brand connects to its Instagram, TikTok, WhatsApp and Facebook and auto-generates video, photo and carousel posts with captions, music and auto replies (follow the CarmaCars REQ-615 strategy rules).
- Asked (added, recorded Dec 4 from the chat audit): Dec 2
- Owner (Dec 4 audit): "Make sure that ChatGPT business profile is checked on a regular basis for each business and set up for each business."
- Added Rule (Dec 4 audit): ChatGPT business profile per business, checked regularly. Each business has a ChatGPT business profile that is set up and checked on a regular basis.
- Done when: the role, the tracker, the profile and the calendar exist and are in use.
- Added Done when (Dec 4 audit): each brand has the four connections live and a scheduled job proving posts in three formats.
- Added Done when (Dec 4 audit): each business has a profile and a weekly check log.

### REQ-010 Investor portal and self-healing site
- Status: not started
- Proof: none yet
- Test: GAP
- Asked: Nov 24, Nov 25
- Owner: every business's investor portal holds its business plan, financial forecast, investor pitch deck, feature decks and a what's new feed (Nov 24) / the site heals itself from a database of fixes, not Claude on a schedule (Nov 25)
- Rule: PiggyBank has an investor portal with its plan, forecast, deck, feature decks and updates feed, and the CarmaCars self-heal (fix database matched to site health, errors and Search Console) is ported.
- Done when: the investor portal shows each document and the self-heal applies a known fix in a test.

### REQ-011 PiggyBank stays separate from Almash
- Status: not started
- Proof: spec only
- Test: GAP
- Asked: Nov 20, Nov 21
- Owner: "Do NOT mention PiggyBank on the Almash public site (almash.ca)" / PiggyBank must stay separate
- Rule: PiggyBank runs on its own server, with its own GitHub organisation, Cloudflare and store accounts; nothing shared with the Almash builds; the Almash hub reaches it only by API key. It is never named on almash.ca (platform REQ-006).
- Done when: no PiggyBank mention on almash.ca, and no shared account or secret with the Almash builds.

### REQ-012 Card processor: Stripe and Helcim are out
- Status: not started
- Proof: none yet
- Test: GAP
- Asked: Nov 24, Nov 29
- Owner: all payments go through one processor, nothing on Stripe (Nov 24, after Stripe closed the CarmaCars account); Helcim declined (Nov 25)
- Rule: PiggyBank takes payments in crypto (USDT and USDC on the chains the owner lists) to its own wallets; no card processor and no Stripe (OPEN_QUESTIONS 2).
- Done when: payments run through the chosen provider in production, with webhooks, refunds and tests.

### REQ-013 The master spec and this file hold everything; nothing lives only in chat
- Status: in progress
- Proof: docs/owner/master-spec.md, this file
- Test: GAP
- Asked: Nov 27, Dec 2
- Owner: "Nothing lives only in chat." / "Every instruction from this chat written into each repo's docs/owner/requirements.md ... committed and pushed." (Dec 2)
- Rule: Every new owner instruction for this business is added here (his words, date, Done when) before work starts, and docs/owner/master-spec.md is kept current.
- Asked (added, recorded Dec 4 from the chat audit): Dec 2
- Owner (Dec 4 audit): "I need an extremely, like, super thorough document, like a master spec doc about each business to be sent to it for reference as to memory."
- Added Rule (Dec 4 audit): A master spec per business. Each business has an extremely thorough master spec document, kept as its reference memory.
- Done when: every owner instruction about this business has a REQ here.
- Added Done when (Dec 4 audit): each business has a master spec in the shared Claude Code project.

### REQ-014 PiggyBank card platform rules
- Status: not started
- Proof: hotfix-notes spec in the platform repo; R2 issuer adapter built locally
- Test: GAP
- Asked: Nov 20 21:37 to 22:07
- Owner: "rewards on every dollar spent (redeemable) and card tiers" / "Piggybank needs to be posting on x as well as other socials" / "Blowfish is my supplier"
- Rule: Issuer adapter (supplier: Blowfish, also called Pufferfish) with a fake; tiers; points ledger; minimum redemption; no cash-out of points; no money back during a dispute; referral payout into the card within 2 weeks of the referred spend; Telegram bot; posts on X, Telegram, Meta and TikTok, organic and paid, each approved by staff (platform REQ-007).
- Done when: the platform runs against the fake issuer with tiers, points, redemption and the bot.

### REQ-015 Own build, own accounts, lowest priority
- Status: not started
- Proof: docs/handoff/OWNER_STEPS.md
- Test: GAP
- Asked: Nov 2026
- Owner: piggybank.cards redone on a fully separate build, account and codebase; lowest priority / PiggyBank should also get the CarmaCars-derived features, built later as its own separate build
- Rule: PiggyBank is built after the other Almash builds, on its own server and accounts, with the CarmaCars-derived features that fit a card business.
- Asked (added, recorded Dec 4 from the chat audit): Nov 12 and Nov 13
- Owner (Dec 4 audit): "Piggybank would have to be separate" / "You should build them for piggy bank as well. They'll have to get built later on into a separate thing."
- Added Rule (Dec 4 audit): Built too, as a separate setup. PiggyBank gets the ported features, built later, in its own separate setup.
- Done when: the separate build is live on its own server.
- Added Done when (Dec 4 audit): PiggyBank gets the ported features in its own separate setup.

### REQ-016 No KYC wording; legal check
- Status: not started
- Proof: none yet
- Test: GAP
- Asked: Nov 20
- Owner: no KYC at all; copy never says KYC is required
- Rule: Site copy never says KYC is required. Before launch the lawyer confirms the card programme, the wording and the issuer's terms meet the rules that apply (Canadian anti-money-laundering rules and the issuer's own obligations).
- Done when: the lawyer's sign-off on the programme and copy is on file.

### REQ-017 Guide, academy and investor deck per business
- Status: not started
- Proof: not started
- Test: to be added with the work
- Asked: Nov 14 (recorded Dec 4 from the chat audit)
- Owner: "Make an academy and guide and investor deck for each of those businesses"
- Rule: Every business has its own guide, academy and investor deck, kept accurate per release.
- Done when: each repo has all three and a check that every guide button exists.

### REQ-018 Mobile text fits; What's new and Report a bug on every build
- Status: not started
- Proof: not started
- Test: to be added with the work
- Asked: Nov 14 (recorded Dec 4 from the chat audit)
- Owner: "on mobile, there’s a bunch of things that don’t show up properly, like the what’s new and report a bug thing. The text is just going off on the sides. Make sure to implement all of these for all the Elmash builds."
- Rule: Each build has the What's new and Report a bug features, with no text off the screen on phones.
- Done when: an e2e test at 360 px shows both with no overflow on each build.

### REQ-019 Accounting on the sites, no Xero
- Status: not started
- Proof: not started
- Test: to be added with the work
- Asked: Nov 16 (recorded Dec 4 from the chat audit)
- Owner: "Fuck xero, do the accounting locally on the sites."
- Rule: No Xero or QuickBooks link; each site keeps its own books.
- Done when: no Xero code in any repo; each site has a books page.

### REQ-020 AI agents per VA role, supervised
- Status: not started
- Proof: not started
- Test: to be added with the work
- Asked: Nov 30 (recorded Dec 4 from the chat audit)
- Owner: "they should exist for every business. But for the Almash businesses, they can probably be shared, or they could be supervised by a Almash master agent maybe, or something."
- Rule: After the builds, VA-role agents exist for the Almash businesses, shared or under an Almash master agent, supervised by an Admin or a full-time VA.
- Done when: the setup is chosen with the owner and a test escalation is handled.

### REQ-021 Map every notification and email, then add the missing ones (platform REQ-030, REQ-035)
- Status: in progress
- Proof: docs/notifications/registry.md (every email, who gets it, channel, wired or not, gaps against the CarmaCars standard)
- Test: GAP (a check that fails a build when a catalogued event has no registry entry comes with the build step)
- Asked: Dec 5 09:30 Toronto
- Owner: "Make sure all notifications and emails are mapped out for Almash businesses"
- Rule: every event in this business has a registry entry (recipient, channel, template, wired in code). Each Verified gap is built with this business's branding and sender; Candidate gaps are checked against the code first. Email goes through Amazon SES only.
- Done when: the registry has no Candidate left, every Verified gap is built with a test, and a check fails a build that adds an event with no registry entry.

### Better home hero, games and animations (platform REQ-069)
- Status: in progress
- Proof: src/app/(site)/page.tsx and globals.css (hero: a Telegram chat with a card), packages/kit/src/fx
- Test: this repo's suite (unit, e2e, Lighthouse where it runs) and the phone and desktop screenshots in the project thread
- Asked: Dec 5 14:27
- Owner: "The hero's on each Almash brand can be more interesting and better laid out and the games can be better built and so can the animations"
- Rule: the home hero has this brand's own look and works on phone and desktop; games are original, smooth, with sound and a mute switch; animations use transform and opacity, never shift the layout and stop with prefers-reduced-motion and the Pause animations control (design kit and style guide). The prize is still drawn by the database.
- Done when: the hero, games and animations are on the default branch, checked on phone and desktop, with the suite green.
### REQ-021 SEO pages for every business to the extent of CarmaCars
- Status: in progress
- Proof: gap matrix in the project files (seo/almash-brand-gap-matrix.md); work on branch claude/seo-pages-dec5, one PR per brand
- Test: the brand's SEO audit (almash-seo-audit in CI) and a coverage test over its page list
- Asked: Dec 5 14:24
- Owner: "U haven't built all of the SEO pages for each business to the extent that we built them for CarmaCars, fix that"
- Rule: each brand gets every SEO page type CarmaCars has that fits its business (place pages, service by place pages, entity pages, guides, comparisons, reviews, price pages, languages where the market needs them, sitemaps by family, structured data, internal links, Search Console sync, IndexNow, the quality gate and the copy lint), built from the brand's own real data, with its own branding. No invented facts: a missing fact leaves its sentence out. Page text comes only from the server's own model. No Vercel, no Workers AI, no paid AI API. Nothing from CarmaCars or other brands appears in a brand's pages.
- Done when: the brand's gap matrix row shows every applicable page type built or an owner-input reason it is not, the brand's audit and tests pass, and the PR is merged.
### REQ-070 Coin grid: a page for every coin x reason x feature x place (platform REQ-080)
- Status: in progress
- Proof: src/lib/seo-grid/crypto.ts, routes /crypto, /crypto/[coin]/[[...rest]], /crypto-list/[letter]; kit crypto-coins (kit-v0.12.0)
- Test: src/lib/seo-grid/crypto.test.ts (grammar, counts, sampled pages for words, slots, banned wording, titles)
- Asked: Dec 6 05:51
- Owner: "Token Rocket and Piggy Bank should have a lot of pages because they work literally anywhere. And there's a lot of different types of cryptocurrency, so it can get indexed. Like another multiplier could be all of the different types of cryptocurrency. And then another multiplier could be all the reasons why you might want, our service. So for Token Rocket, it's crypto marketing. And for Piggy Bank, it's non-KYC'd charge cards or debit cards or credit cards, whatever you want to call it. And then another multiplier is one of our features maybe, or information about us or something like that. I'm sure you can figure it out, but that has to have the most indexed pages out of all of them because those ones rely the most on just organic traffic."
- Rule: addresses /crypto/<coin>[/<reason>[/<feature>]][/in/<place>] with every coin of the shared list, 28 reasons, 4 features and every place; the sitemap lists only pages with no place, the rest is served on demand; a coin or place that fails the gate is noindex, follow. Copy never says a coin is supported, a merchant accepts the card, or states a fee, limit or rule; it never claims anonymity or legality.
- Done when: the grid is on the default branch and deployed, measured counts are reported, and the suite is green.

### REQ-071 No business has more than 5 billion SEO pages (platform REQ-084)
- Status: done in code, deploy follows
- Proof: src/lib/seo-grid/places.ts (inGrid, GRID_PLACES, placeBySlug, placeCount), counts in src/lib/seo-grid/crypto.test.ts
- Test: crypto.test.ts asserts the coin grid addressable count is between 3 and 5 billion; grid.test.ts asserts 3,000 to 3,500 served places
- Asked: Dec 6 07:48 Toronto (50 billion), 07:54 (1 billion), 07:55 (strategically), 08:14 (5 billion, supersedes 1 billion)
- Owner: "We need to reduce the SEO pages significantly. I think anything over the 50 billion range is too much. So let's cut it back." Then: "there's no point in having more than 1 billion pages per business". Then: "when you're doing these cuts, do it strategically." Then (08:14): "I think 1 billion pages is too little. Let's keep it at 5 billion pages. And make sure that you're not just wasting all the data that we have collected by having all of these pages. Just merge data, and all of this should actually just result in more thorough SEO pages rather than deleting all of that data and having a ton of thin pages. Compiling all this stuff should result in mega thorough, mega long pages."
- Folded (08:14 "merge data"): a coin page in a place also lists the nearby places that have no page of their own, instead of linking them to nothing.
- Rule (5B): every grid serves every country, the Canadian provinces, every Canadian city and the Canadian neighbourhoods with a census population (3,250 places); 10,746 coins x 141 x 3,251 = about 4.9B. Earlier cut rule follows.
- Rule: every coin, reason, feature and use stays (they are the searches); every grid serves every country (the owner statement: worldwide), the Canadian provinces and the 300 largest Canadian cities (565 places). 10,746 coins x 141 x 566 = 0.86B (was about 398B). Other places, including the 1,475 neighbourhoods that were reviewable, answer not found. The sitemaps list pages with no place only, so no sitemap URL is dropped.
- Done when: the count is measured under 5B, the suite passes, and it is deployed.

### REQ-072 Every removed page redirects once to its closest live page (platform REQ-101, CarmaCars REQ-858)
- Status: in progress
- Proof: src/lib/seo-grid/retired.ts; redirect before notFound in src/features/seo/CryptoView.tsx (/crypto), CompareCoins.tsx (/compare/coins, /compare/networks), SeoPage.tsx (/spend, /top-up, /compare, /alternatives) and src/app/(site)/in/[place]/page.tsx (/in); kit 0.32.1 removed-pages
- Test: src/lib/seo-grid/retired.test.ts (a foreign city goes to its country, a small Canadian place to a served place, served and unknown slugs untouched, no chains)
- Asked: Dec 11 2026 (owner via the coordinator: "Make sure that's done every single time from now on")
- Owner: "Make sure that's done every single time from now on"
- Rule: a place the 5B cap cut (REQ-071: only the grid places are served) answers a permanent redirect (Next.js sends 308) to the same page on its nearest served place; redirected addresses are never in a sitemap (sitemaps list reviewed grid places only); no chains. Any later cut ships with its redirect.
- Done when: merged, deployed, and a cut place URL on live answers a permanent redirect.

### REQ-073 Fresh pages for Google's January 2027 core update (platform REQ-110, CarmaCars REQ-1229)
- Status: in progress (queue side only; PiggyBank has no dated written-page table yet)
- Proof: db/migrations/0061_content_freshness.sql (stale reason in gsc_rewrite_queue and gsc_sync_finish); src/features/portal/SearchConsole.tsx (rewriteReasonText); kit 0.44.2
- Test: db/tests/61_content_freshness.sql
- Asked: Dec 21 2026 (owner, via the coordinator: "Follow this everywhere", on a post about Google's January 2027 freshness update)
- Owner: "Follow this everywhere". A date is the day the facts changed, never a stamp; find old pages that still win clicks, fix what changed, answer the next question, then the date moves.
- Rule: a written page's date moves only when its content changes. A page with 3 or more clicks in 28 days and no content change for 180 days is queued for a rewrite with reason stale.
- Done when: a dated written-page table exists with the kit trigger and content_dates, merged, deployed, and Search Console in /staff lists a stale page with the reason "Still clicked, content not changed for 180 days".

### REQ-074 A cookie jar guessing game (platform REQ-111, CarmaCars REQ-1250)
- Status: in progress
- Proof: src/features/play/PlayReveal.tsx, src/components/client.tsx (reveal), db/migrations/0062_cookie_jar_title.sql; kit 0.45.1 games/Jar
- Test: db/tests/07_careers_games.sql
- Asked: Dec 16 2026 (owner, relayed Dec 21)
- Owner: "Add in a game about guessing how many cookies are in the cookie jar, and add it to all Almash businesses as well."
- Rule: the welcome prize is revealed by the cookie jar; the database still draws the prize from the prizes already set; no new discounts.
- Done when: deployed (blocked on the server) and /play shows the jar.

### REQ-075 Money in and card settlement: no payment is lost, doubled or priced wrong
- Status: in progress
- Proof: db/migrations/0065 and db/tests/65
- Test: added with the work; the full suite and screenshots at phone and desktop width
- Asked: Dec 24 2026
- Owner: "Brainstorm as many things that would make any of the builds better, and do very thorough testing on every single build, and then implement it. And do all of the ideas that I've previously noted, implement them all right now."
- Rule: one chain transaction may pay several people; a short tier payment is kept as balance; parts of a clearing, a forced clearing, a hold that settles lower, a refund with a chargeback, another currency and an old rate are each settled right; points follow the settled amount.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.

### REQ-076 Approvals, account access and concierge money
- Status: in progress
- Proof: db/migrations/0066 and db/tests/66
- Test: added with the work; the full suite and screenshots at phone and desktop width
- Asked: Dec 24 2026
- Owner: "Brainstorm as many things that would make any of the builds better, and do very thorough testing on every single build, and then implement it. And do all of the ideas that I've previously noted, implement them all right now."
- Rule: two-person limits cannot be split or switched off by one Admin; an approver sees old and new values; settings have ranges; closing an account never strands money; sign-in links need a tap in the browser that asked; a person proves the PIN before changing email, password or Telegram.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.

### REQ-077 Its own server can be set up from an empty machine
- Status: in progress
- Proof: infra/, .github/workflows/ci.yml
- Test: added with the work; the full suite and screenshots at phone and desktop width
- Asked: Dec 24 2026
- Owner: "Brainstorm as many things that would make any of the builds better, and do very thorough testing on every single build, and then implement it. And do all of the ideas that I've previously noted, implement them all right now."
- Rule: bootstrap, database, migrations, backup, restore, staging and deploy run as written in docs/handoff/GO_LIVE.md; CI proves the real commands; the server login has only the listed database functions; no link to any other company system.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.

### REQ-078 Cardholder web account: no overlapping text, every button answers
- Status: in progress
- Proof: src/app/account, db/migrations/0067, 0068
- Test: added with the work; the full suite and screenshots at phone and desktop width
- Asked: Dec 24 2026
- Owner: "There's a lot of stuff that still looks like it's buggy and has text overlapping. I want very thorough testing of every single business's builds, apps, websites, everything."
- Rule: every page reads well at 320, 375, 768 and 1440; every action shows its result; support cases, lost card, quotes, statements, subscriptions, security centre and first steps work end to end.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.

### REQ-079 Telegram bot and Mini App
- Status: in progress
- Proof: src/features/card/bot.ts, db/migrations/0069, 0070
- Test: added with the work; the full suite and screenshots at phone and desktop width
- Asked: Dec 24 2026
- Owner: "Brainstorm as many things that would make any of the builds better, and do very thorough testing on every single build, and then implement it. And do all of the ideas that I've previously noted, implement them all right now."
- Rule: every command answers, bad input gets a clear reply, card numbers sent by people are masked, money actions have two steps, buttons open the right page signed in, and the account opens inside Telegram.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.

### REQ-080 Team portals: one work list, one inbox, no broken pages
- Status: in progress
- Proof: src/app/staff, src/app/admin, db/migrations/0071, 0072
- Test: added with the work; the full suite and screenshots at phone and desktop width
- Asked: Dec 24 2026
- Owner: "There's a lot of stuff that still looks like it's buggy and has text overlapping. I want very thorough testing of every single business's builds, apps, websites, everything."
- Rule: Today is one ordered list; one inbox for every channel; every page works for its role on a phone; approvals show what changes; accidental money actions ask first.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.

### REQ-081 Growth desk, books and profit
- Status: in progress
- Proof: src/app/staff/growth, db/migrations/0073, 0074
- Test: added with the work; the full suite and screenshots at phone and desktop width
- Asked: Dec 24 2026
- Owner: "Brainstorm as many things that would make any of the builds better, and do very thorough testing on every single build, and then implement it. And do all of the ideas that I've previously noted, implement them all right now."
- Rule: a growth role; backlinks and listings tracker; holiday campaigns planned ahead; weekly profile check; the books include the card business in the right currency; profit for each cardholder; licensing screens; visitor countries.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.

### REQ-082 Public website: better hero, real fees, tiers and calculators
- Status: in progress
- Proof: src/app/(site), db/migrations/0075
- Test: added with the work; the full suite and screenshots at phone and desktop width
- Asked: Dec 24 2026
- Owner: "Brainstorm as many things that would make any of the builds better, and do very thorough testing on every single build, and then implement it. And do all of the ideas that I've previously noted, implement them all right now."
- Rule: the fee, tiers, points and concierge offer are shown on the pages people read first; menu, search, chat, comparison and coin pages lead somewhere useful; nothing is hidden on a phone. Pages for places under full sanctions do not offer the card.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.

### REQ-083 Emails, status, terms and transparency
- Status: in progress
- Proof: emails/, src/app/(site)/status, db/migrations/0076, 0077
- Test: added with the work; the full suite and screenshots at phone and desktop width
- Asked: Dec 24 2026
- Owner: "Brainstorm as many things that would make any of the builds better, and do very thorough testing on every single build, and then implement it. And do all of the ideas that I've previously noted, implement them all right now."
- Rule: every event that matters to a person has an email or a notice in this brand; cardholder terms, points terms, freeze policy, support promise and account deletion are public; status and transparency show only true, measured facts.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.

### REQ-084 Phone app: fixed, native and ready for the stores
- Status: in progress
- Proof: apps/piggybank-native, src/server/mobile*.ts, db/migrations/0078
- Test: added with the work; the full suite and screenshots at phone and desktop width
- Asked: Dec 24 2026
- Owner: "There's a lot of stuff that still looks like it's buggy and has text overlapping. I want very thorough testing of every single business's builds, apps, websites, everything."
- Rule: every link, tab, alert, sheet and sign-in works; safe areas and keyboard are respected; it works offline; every website page has its screen; the store folder is complete up to the accounts.
- Done when: merged with the suite green, and every page it touches was looked at on phone and desktop.
