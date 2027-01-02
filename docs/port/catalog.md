# Catalog: what the reference platform has, and where it is here

REQ-003. One line for each feature of the reference platform and of the platform's shared kit. Checked against the code on January 2, 2027.

- **Here**: built and tested. The proof is the file and the line.
- **Partly**: part of it is here. The line says what is missing.
- **Not built**: it fits and is not here yet. The line says what to copy.
- **Not needed now**: it could fit, with the reason it waits.
- **Does not fit**: the reason in one line.

Change the line in the same commit as the feature. `src/lib/catalog.test.ts` fails when a state is unknown, a reason is missing or a file is gone.

## Features

| Feature | State | Proof, or the reason |
|---|---|---|
| **Customers: messages and account** | | |
| Welcome, sign-in link and account emails in this brand | Here | `db/migrations/0132_emails_and_leads.sql:35` |
| A notice on a new sign-in and on a password or email change | Here | `emails/catalogue.json:91` |
| One engine for every notice, with a registry of who hears what | Here | `src/server/mail.ts:28` |
| Each person sets their own notices; money and security ones stay on | Here | `db/migrations/0022_notify_prefs.sql:113` |
| Emails leave within a minute, are tried again and never late | Here | `db/migrations/0120_waiting_and_late_messages.sql:24` |
| Emails that are due together go as one | Here | `src/server/jobs.ts:66` |
| A bounced address is stopped and told once | Here | `src/app/api/webhooks/ses/route.ts:20` |
| Push in the browser and on phones, with quiet hours | Here | `src/server/jobs.ts:17` |
| A receipt when a payment arrives, a word when it does not | Here | `emails/catalogue.json:17` |
| A view as another person shows what they see and changes nothing | Here | `db/migrations/0010_account_extras.sql:74` |
| Account deletion, on the site and in the app | Here | `db/migrations/0080_account_deletion.sql:156` |
| Points, tiers and a leaderboard | Here | `db/migrations/0070_account_fixes.sql:201` |
| One Telegram account and one email account of a person are joined | Here | `db/migrations/0152_money_and_accounts.sql:520` Two accounts of any kind: the person confirms both, an Admin joins, a second Admin when money moves. |
| Address boxes offer real addresses | Here | `src/server/address-towns.ts:10` Towns and regions of the chosen country from our own place list, the postal code checked as each country writes it, and the right fill-in names for the browser and the phone. Street lookup is left out on purpose: it exists only as an outside service that would read every private address while it is typed. A saved address is no source either: it is sealed and deleted after 90 days. |
| **Leads and follow-up** | | |
| A lead hears back at once | Here | `src/server/actions/public.ts:25` |
| A form left unfinished becomes a lead and gets one email with its link | Here | `db/migrations/0115_sales_followup.sql:154` |
| Two leads of one person are joined | Here | `db/migrations/0132_emails_and_leads.sql:376` |
| Interest score with the reasons, and it cools down | Here | `db/migrations/0074_team_desk.sql:17` |
| Where leads come from, in one view | Here | `db/migrations/0063_lead_dashboard.sql:49` |
| A lead nobody took is brought up again, by day | Here | `db/migrations/0132_emails_and_leads.sql:224` |
| Leads handed out in turns or waves | Not needed now | One small team: one person claims a lead. Turns help only with several salespeople. |
| Up to four messages to a person who asked and went quiet | Here | `db/migrations/0134_lead_answers.sql:43` |
| The team emails a lead from its page | Here | `src/server/lead-email.ts:2` |
| The team adds the email address of a lead that left none | Here | `db/migrations/0145_people.sql:116` |
| Who waits is worked out from the newest message | Here | `db/migrations/0120_waiting_and_late_messages.sql:149` |
| "Ok" and "thanks" wait for nobody | Here | `db/migrations/0145_people.sql:16` |
| The person is only for a person: nothing automatic | Here | `db/migrations/0122_reply_reach.sql:40` |
| A typing mistake in an email address is told before sending | Here | `src/components/field-problem.ts:1` |
| A licensee's lead books a call from set hours | Here | `src/server/calls.ts` On the licensing page, website and app, once an Admin has entered the hours and the link (0149). |
| Visitors and requests reach a milestone: the team is told | Here | `db/migrations/0144_watch.sql:72` |
| **Chat and inbox** | | |
| One inbox for Telegram, email, the website chat, support, cases and social | Here | `db/migrations/0074_team_desk.sql:65` |
| Saved replies and Send and next | Here | `db/migrations/0074_team_desk.sql:203` |
| The website chat: ready answers, the site's model, an agent, then a person | Here | `db/migrations/0130_agents_six_misses.sql:29` |
| Two questions in one message get two answers | Here | `src/features/chat/guardrails.ts:4` |
| The chat speaks first, a few times a visit | Here | `src/components/chat-nudge.tsx:3` |
| A visitor leaves an email or a Telegram name in the chat | Here | `db/migrations/0132_emails_and_leads.sql:252` |
| Cards with items in the chat | Does not fit | One product: there is no list of items to show. |
| Emails to the business are read, filed and answered here | Here | `db/migrations/0147_mail_in.sql:81` Off until the owner sets up receiving (GO_LIVE, step 13c). |
| A customer set aside by a mail filter is found | Here | `db/migrations/0147_mail_in.sql:216` |
| Phone calls, texts, missed calls, caller pop-up, voice | Does not fit | This brand has no phone line. Telegram is the main channel. |
| Messages by a second chat app | Does not fit | Telegram is the main channel. |
| **Marketing** | | |
| Campaigns to people who agreed, with a daily limit and a way out | Here | `src/server/jobs.ts:169` |
| Never two marketing emails to one person in two days | Here | `db/migrations/0145_people.sql:67` |
| A draft before each holiday, approved by an Admin | Here | `db/migrations/0076_growth_role_and_desk.sql:137` |
| A greeting on each holiday, with points | Here | `db/migrations/0108_holiday_greetings.sql:52` |
| Promo codes with limits and an end | Here | `db/migrations/0011_concierge_money.sql:29` |
| Prize games for new leads | Here | `src/features/play` |
| A monthly social calendar, approved before it posts | Here | `db/migrations/0033_social.sql:69` |
| Posts go to the channels, and comments come to the inbox | Here | `src/server/jobs.ts:225` |
| Backlinks, listings, the ChatGPT profile and communities in one desk | Here | `db/migrations/0076_growth_role_and_desk.sql:79` |
| Ask for a review, and show only real ones | Here | `db/migrations/0011_concierge_money.sql:366` |
| Referral links and what partners earn | Here | `src/app/partners/[code]/[key]/page.tsx:19` |
| **Money and papers** | | |
| The double-entry ledger, books, bills and profit | Here | `db/migrations/0077_books_profit_licensing_social.sql:264` |
| Money out needs a second Admin | Here | `db/migrations/0069_access_and_approvals.sql:162` |
| An order paid twice is seen the same day | Here | `db/migrations/0069_access_and_approvals.sql:522` |
| Refund of a concierge order | Here | `db/migrations/0069_access_and_approvals.sql:556` |
| Licence invoices by themselves, with a pay page | Here | `db/migrations/0014_licensing.sql:215` |
| An invoice to any person or company | Here | `db/migrations/0148_bills_invoices_payouts.sql:311` |
| Record, move, split and correct a payment by hand | Here | `db/migrations/0152_money_and_accounts.sql:145` Against an invoice we sent, a licence invoice or a concierge order. |
| A paused coin or network is offered nowhere public | Here | `db/migrations/0152_money_and_accounts.sql:687` Its own page says so with a plain note. |
| Partner payouts in one approved run | Here | `db/migrations/0148_bills_invoices_payouts.sql:463` |
| Recurring bills with a reminder | Here | `db/migrations/0148_bills_invoices_payouts.sql:73` |
| Documents to sign online, with a certificate | Here | `db/migrations/0074_team_desk.sql:682` |
| Any PDF, with places to fill in, to several signers | Partly | `src/features/portal/SendDocument.tsx:14` One signer and our own texts here. The rest is being built on another branch. |
| Card payments, bank transfers, deposits, payment plans | Does not fit | People pay in crypto. No card processor. |
| Payroll, commissions for staff, staff cards | Does not fit | No sales staff with commission and no payroll in this product. |
| **Agents** | | |
| An agent for each role of the team, off until an Admin switches it on | Here | `db/migrations/0066_role_agents.sql:3` |
| Agents look up before they answer and promise nothing | Here | `db/migrations/0094_agent_guards.sql:7` |
| An agent always answers, or a person is told | Here | `db/migrations/0124_agents_always_answer.sql:113` |
| Work nobody finished comes back, and a person sees it | Here | `db/migrations/0124_agents_always_answer.sql:217` |
| Agents learn from how the team answers | Here | `db/migrations/0135_agents_learn.sql:86` |
| What an agent did can be taken back | Here | `db/migrations/0114_agent_undo.sql:1` |
| What the team asks an agent to send goes out | Here | `db/migrations/0145_people.sql:107` |
| A daily limit on what the site's model may cost | Here | `db/migrations/0012_engage.sql:26` |
| Each agent has a name | Not built | Waits for the owner to choose the names. |
| A second reader checks the agents' messages each day | Not built | Copy the reference platform's daily review of agent messages once the agents are switched on. |
| **The team** | | |
| One portal by role, with a growth role | Here | `db/migrations/0076_growth_role_and_desk.sql:19` |
| To-dos, one for each event, that close by themselves | Here | `db/migrations/0103_todo_rules.sql:25` |
| Alerts by role, channel and quiet hours | Here | `db/migrations/0079_comms_status_terms.sql:391` |
| Who saw an alert, and who is told | Here | `db/migrations/0097_alert_opened.sql:21` |
| Each alert opens its own row | Partly | `db/migrations/0097_alert_opened.sql:21` Alerts about applications, approvals, broadcasts, shipments, reviews, bills, staff and status open the list. It needs kit 0.126 and a migration for these places. |
| One daily summary for the team, one for Admins | Here | `db/migrations/0010_account_extras.sql:319` |
| Search over pages and records | Here | `src/app/staff/search/find/route.ts:14` |
| Lists with find, filters and a sort that is remembered | Here | `db/migrations/0112_list_sorts.sql:7` |
| Every drop-down can be searched | Here | `src/app/layout.tsx:7` |
| Guides, academy and What's new | Here | `db/migrations/0016_learn.sql:54` |
| Bug reports with pictures | Here | `src/app/api/bug-report/route.ts:3` |
| Townhall: plan, agenda, notes, Add to calendar | Here | `src/server/calendar.ts:6` |
| Hiring: roles, applications, interviews, emails | Here | `db/migrations/0074_team_desk.sql:333` |
| Interview invites for the calendar, and a reminder the day before | Here | `src/features/team/calendar.ts:12` |
| The staff agreement is signed before the work starts | Here | `src/app/staff/agreement/page.tsx` |
| Team chat | Not needed now | The team talks in Telegram. |
| Time clock, field jobs, location | Does not fit | No field work and no shifts in this product. |
| **The site** | | |
| Pages for each coin, reason, feature and place, checked before they show | Here | `src/lib/seo-grid/crypto.ts` |
| Site map of live pages only, and the search engines are told | Here | `src/server/jobs.ts:94` |
| Search Console numbers in Admin | Here | `db/migrations/0048_search_console_sync.sql:126` |
| Google or Bing gets errors: an alert | Here | `db/migrations/0052_crawl_watch.sql:78` |
| Google stops reading the site: an alert | Here | `db/migrations/0143_every_page_told.sql:84` |
| Questions buyers ask, in one kind of page | Not needed now | Being built on another branch. |
| A weekly look at a drop in search and in AI answers | Partly | `db/migrations/0076_growth_role_and_desk.sql:90` The growth person writes the AI answers down. Nothing compares the weeks by itself. |
| Text pages for AI readers | Here | `src/app/llms.txt/route.ts` |
| Recent searches | Here | `src/components/search-box.tsx:2` |
| A failed page is kept and told | Here | `db/migrations/0042_self_heal.sql:327` |
| A slow team page is named the next day | Here | `db/migrations/0144_watch.sql:50` |
| A failed job stays on the list until it works | Here | `db/migrations/0144_watch.sql:15` |
| Self-healing, and a repair that comes back by itself | Here | `db/migrations/0138_heal_back_on.sql:15` |
| A nightly walk through every page | Here | `src/server/page-watch.ts` Every public page each night, and a share of the search pages (0149). Team pages are walked before a release. |
| Photo, place and item pages, filters, feeds | Does not fit | One product: no catalogue, no places and no photos of items. |
| Recordings of visits | Does not fit | Kept off on purpose: people here expect privacy. |
| **The phone app** | | |
| A real app for iPhone and Android with every page of the site | Here | `apps/piggybank-native/parity.json` |
| Camera, app lock, share sheet, push, widgets | Here | `apps/piggybank-native/package.json:47` |
| Pages that open without signal | Here | `apps/piggybank-native/src/offline.ts` |
| Speak instead of typing | Here | `src/components/speak.tsx` In the account and the team portal on the website, and in the app. |
| Sample data for a look without an account | Here | `apps/piggybank-native/src/demo/index.ts` |
| **Security and server** | | |
| The database decides who may do what, tested | Here | `db/tests/02_security.sql:8` |
| Two steps for staff, passkeys too | Here | `db/migrations/0069_access_and_approvals.sql:3` |
| Proof of work on forms | Here | `src/lib/auth/pow.ts` |
| Nightly backup and restore test, second copy | Partly | `infra/lib/backup.sh:168` Dumps, changes by the minute, settings and uploaded files leave the server encrypted, each dump is restored and counted first, and `pb health` faults an old copy (`infra/lib/ops.sh:343`). It runs once the server is live and the owner has made both buckets. |
| The audit log in words | Here | `src/features/card/format.ts:19` |

## Parts of the shared kit that are not used as they are

| Feature | State | Proof, or the reason |
|---|---|---|
| answers | Not needed now | The questions pages are being built on another branch. |
| attest | Here | `apps/piggybank-native/src/pow.ts` Own way: the phone proves work. The kit's device check was never tried on a real phone. |
| audit | Here | `src/features/card/format.ts:19` Own words for each line. |
| browse | Does not fit | No list of items. |
| calendar | Here | `src/features/team/calendar.ts:2` |
| css (older browsers) | Does not fit | It repairs a style tool this site does not use. |
| inbox | Here | `db/migrations/0074_team_desk.sql:65` Own inbox, older than the kit's. |
| lens | Does not fit | Recordings of visits stay off: people here expect privacy. |
| motion | Here | `src/app/globals.css:72` Own movements. Its email hint is taken from the kit's forms. |
| page-time | Here | `src/instrumentation.ts:5` |
| personal-page | Does not fit | No sales people or owners with a page. Partners have theirs at /partners. |
| reply-watch | Here | `db/migrations/0120_waiting_and_late_messages.sql:149` Own version. |
| sort | Here | `db/migrations/0112_list_sorts.sql:7` Through the kit's list tools. |
| steps | Does not fit | No order with many hands in it. |
| voice | Does not fit | No phone line. |
| mail-in | Here | `src/features/mail-in/parse.ts:1` The kit reads the words and names the machines; files and the results of Amazon SES are read here. |
| demo | Here | `apps/piggybank-native/src/demo/index.ts` Own sample data. |
| SQL answer-order | Here | `db/migrations/0130_agents_six_misses.sql:29` |
| SQL chat-cards | Does not fit | One product, no cards to show. |
| SQL chat-waiting | Here | `db/migrations/0145_people.sql:16` The "thanks" rule. Facts while a person is awaited: 0130. |
| SQL feed-order | Does not fit | No feed of items. |
| SQL follow-ups | Here | `db/migrations/0134_lead_answers.sql:43` |
| SQL hot-reasons | Here | `db/migrations/0074_team_desk.sql:17` |
| SQL lead-email | Here | `db/migrations/0065_kit_050.sql:51` |
| SQL lead-email-add | Here | `db/migrations/0145_people.sql:116` |
| SQL mail-answer, mail-aside, mail-holder, inbound-mail | Here | `db/migrations/0147_mail_in.sql:81` Own version: one conversation is one row, and one address is one open lead. |
| SQL freshness | Here | `db/migrations/0078_public_site.sql:4` |
| SQL reply-words | Here | `db/migrations/0120_waiting_and_late_messages.sql:149` Own version in the waiting list and its To do. |
| SQL six-misses | Here | `db/migrations/0130_agents_six_misses.sql:83` |
| SQL start-watch, step-reminders | Does not fit | Nothing starts at a set hour and no supplier has steps. |
| SQL todo-rules | Here | `db/migrations/0103_todo_rules.sql:25` Own version. |
| SQL ai-spend | Here | `db/migrations/0012_engage.sql:26` A daily limit instead of a sum of money. |
| SQL agents-learn | Here | `db/migrations/0135_agents_learn.sql:86` |
| SQL alert-who | Here | `db/migrations/0065_kit_050.sql:91` |
| SQL alert-seen | Here | `db/migrations/0097_alert_opened.sql:21` |
| SQL heal-back-on | Here | `db/migrations/0138_heal_back_on.sql:15` |
| SQL slow-pages | Here | `db/migrations/0144_watch.sql:50` |
| SQL bank receipts, card refusals, payouts by a provider, refund-once | Does not fit | No card processor and no bank transfers. |
| SQL text-stop, telephony | Does not fit | No phone line. |

## The newest rules of the platform and the reference platform

| Feature | State | Proof, or the reason |
|---|---|---|
| Milestones of visitors at once and requests in a day | Here | `db/migrations/0144_watch.sql:72` |
| A holiday greeting for everybody who agreed, with points | Here | `db/migrations/0108_holiday_greetings.sql:52` Who gets points by place is on another branch. |
| No two marketing emails within two days | Here | `db/migrations/0145_people.sql:67` |
| Every drop-down can be searched | Here | `src/app/layout.tsx:7` |
| Email typing hint, recent searches, messages shown at once | Here | `src/components/field-problem.ts:1` |
| A view as another person is complete and read only | Here | `db/migrations/0010_account_extras.sql:74` |
| Every automatic answer: ready answer, model, agent, person | Here | `db/migrations/0130_agents_six_misses.sql:29` |
| A person who is with a colleague gets nothing automatic | Here | `db/migrations/0122_reply_reach.sql:40` |
| Two to four follow-ups over several days, by day only | Here | `db/migrations/0134_lead_answers.sql:43` |
| What the team asks of an agent gets past the message limits | Here | `db/migrations/0145_people.sql:107` |
| The agents learn from how the team answers | Here | `db/migrations/0135_agents_learn.sql:86` |
| A failed job is never hidden | Here | `db/migrations/0144_watch.sql:16` |
| An error alert is said once and goes when it is over | Here | `db/migrations/0136_alerts_clear.sql:1` |
| A slow desk page is noticed first by us | Here | `db/migrations/0144_watch.sql:50` |
| Google stops reading: told within a day | Here | `db/migrations/0143_every_page_told.sql:84` |
| Every page is offered to the search engines | Here | `db/migrations/0117_every_page_offered.sql:13` |
| Every alert opens its own row | Partly | `db/migrations/0097_alert_opened.sql:21` See The team above. |
| Every page walked each night | Here | `src/server/page-watch.ts` Public pages each night, with a To do for each problem (0149). |
| A drop in search is told each week | Not built | The weekly comparison needs Search Console connected on the live site. Copy the platform's weekly check. |
| Every agent has a name | Not built | Waits for the owner's choice. |
| A fresh reader of the agents' messages each day | Not built | See Agents above. |
| One sign-in, one waiting list and one inbox for several brands | Does not fit | This product stands alone, with no hub. |
| Partner vehicles, licences, returns, tolls, insurers, deposits, field jobs | Does not fit | No rental and no identity papers here. |
| A second chat app for staff and customers | Does not fit | Telegram is the channel. |
