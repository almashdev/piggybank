---
title: PiggyBank admin guide
blurb: Settings, the concierge, money, campaigns, partners, the team and health.
audience: admin, super_admin
sort: 2
---
## Getting started {#getting-started}
> kind: start
> blurb: The Admin section of the team portal.

As an Admin you see every team page plus the Admin section. A super admin also sees **Team**.

| Admin page | What it is for |
| --- | --- |
| **Overview** | The day at a glance |
| **Settings** | Wording, limits and switches, and lead intent points |
| **SEO and facts** | Facts with their sources, coins and networks, redirects |
| **Emails** | The catalogue and the outbox |
| **Concierge** | Businesses, widget origins, receiving addresses, requests |
| **Tax, codes and invoices** | Tax rules, promo codes and invoices |
| **Accounting** | The books: trial balance, profit and loss, GST/HST return, what partners are owed |
| **Staff agreements** | Who has signed the staff agreement |
| **Referral partners** | Partners, their rates and payouts |
| **Campaigns** | Marketing emails |
| **Usage** | The last 30 days |
| **Careers** | Roles and applications |
| **Prize game** | Prizes and redeeming codes |
| **Health and owner steps** | Background jobs, bug reports and what the owner still has to do |
| **Self-healing** | What the site fixed by itself, what needs you, the fix library and site errors |
| **Agents** | One agent for each staff role: the switch, extra instructions and what each run did |
| **Audit log** | Every sensitive change, by person |

## Accounting {#accounting}
1. Open **Accounting**. Every concierge invoice, referral commission and commission payment is posted by itself within a minute, once, on its Toronto date.
2. Pick a view (**Trial balance**, **Profit and loss**, **Balance sheet**, **General ledger**, **GST/HST return**, **Payouts owed**, **Manual entries**), set the dates and press **Show**. **Download CSV** and **Download PDF** give the same tables to your accountant.
3. Under **Manual entries**, write an entry for what the site does not post (a bank fee, GST/HST paid on a bill, a remittance). Debits must equal credits. An entry is never changed: use **Reverse it** with its number.
4. When a month has ended and matches your records, close it under **Close a month**. On the 1st you get an email titled Books for the month.

## Staff agreements {#agreements}
1. Open **Staff agreements** to see who has signed the current version. The academy stays closed to a team member until they sign.
2. To ask everyone to sign again after changing the wording, change the staff agreement version in **Settings**.

## Settings {#settings}
1. Open **Settings**. Change a value and press **Save** on its row.
2. Under Lead intent points, set how much each action on the site counts toward a lead, and press **Save**.
3. Under Notify: urgent cardholder notices go by Telegram as well as email (on), at most 3 a day per cardholder, and updates are kept 365 days in the cardholder's account. Routine notices are email and in-account only.

## Facts and search {#seo}
1. Open **SEO and facts**. Every fact on the site has a value, a source and the day it was checked.
2. Fill Add or update a fact and press **Save fact**. **Remove** takes one off.
3. Keep redirects with **Save redirect**.

> Important: a fact without a source is never published. Never write a fee or a limit the card issuer has not confirmed.

## The concierge {#concierge}
1. Open **Concierge**. Add a business and press **Add**, then **Add admin** for its admin's email.
2. Set the sites that may embed the widget and press **Save origins**.
3. Set a receiving address for each token and network and press **Save address**.

## Money {#money}
1. Open **Tax, codes and invoices**. Add a tax rule and press **Save rule**.
2. Add a promo code with its percent off, uses and last day, and press **Add code**.

## Campaigns and partners {#campaigns}
1. Open **Campaigns**. Write the email, choose who gets it and press **Save draft**. **Stop sending** stops a campaign that is going out; **Discard** drops a draft.
2. Open **Referral partners**. Press **Add partner** with a name, link code and rate. **Mark paid** records a commission payout.

## The team {#team}
For a super admin: open **Team**.
1. Fill Invite and press **Invite**.
2. **Suspend** ends a person's access at once; **Reactivate** gives it back.
3. A person who lost their second sign-in step: press **Reset second step**.

## Health and owner steps {#health}
1. Open **Health and owner steps**. Owner steps still open are listed; press **Mark done** when one is done, **Undo** if not.
2. Background jobs show their last run. Bug reports take a status: press **Set**.

## Self-healing {#self-healing}
> blurb: What the site fixed by itself, and what needs you.

**Self-healing** shows what the site fixed by itself and what it could not. **Needs you** lists each problem no fix cleared, with what was tried. Fix the cause, then press **Resolve** with one line on what fixed it, or **Save as fix** to add the fix to the library so the site runs it next time. A fix that fails 4 times in a row switches itself off: switch it on again once the cause is fixed. Money is never fixed automatically: a card top-up, the ledger, a payout or a concierge payment always comes to you. Below the fixes, **Site errors, last 3 days** lists the real errors of the site's own code, with no names, addresses or numbers.

## Agents {#agents}
> blurb: Switch an agent on or off, read what it did, and what it can never do.

1. Open **Agents**. Each staff role has one agent: Support, Admin and Super admin. Each starts off, and each line says what is still missing: its key, or its academy.
2. Press **Switch on** when it is ready. **Switch off** stops new work at once.
3. Under Extra instructions write what the agent of that role must know this week, and press **Save**. Do not write prices there: it reads them from the settings.
4. What the agents did lists each run with its steps and its result. **Needs a person** means that you or the team must act. **Run again** starts it once more, **Cancel** stops one that waits.

The Support agent answers people. The Admin and Super admin agents only prepare: they show you the text or the change, and you do it.

Every fee, price and minimum in an answer must be the current value of that same fee in the settings, and every link must go to our own site: the database refuses the rest. It also refuses an answer that asks for an identity document or promises that somebody stays unknown. A long code, such as the reference of a transfer, shows as (hidden) to an agent. The record itself keeps it, so open the record when you need it.

> Important: an agent has no way to move money, change a card, a balance, a limit or a setting, decide a case or give access. Lost money, a blocked card and fraud always go to a person as an urgent To do.

## Emails to you {#emails-to-you}
> blurb: Which staff emails come at once.

Staff emails to an Admin come in one daily email at 07:00, except the kinds you set to come at once (at most 3 an hour). Set each kind under **Settings**, **Emails to you**: at once, daily email or off. Security codes, legal notices, pay and receipts always come at once.

## If something goes wrong {#problems}
> kind: reference

| Problem | What to do |
| --- | --- |
| Cardholders see no card data | The card service is not answering or not connected yet. Check **Health and owner steps**. |
| A campaign went to the wrong people | Press **Stop sending** on **Campaigns** at once. |
| A widget does not load on a business's site | Add that site to the allowed origins on **Concierge**. |
| A staff member is locked out | **Reset second step** on **Team**, or **Reactivate** if suspended. |
| A setting change broke something | Find the old value in the **Audit log** and set it back. |

## Cards {#cards}
> blurb: The card program at a glance, and the rules that need two Admins.

1. Open **Cards**. The overview shows balances, holds, top-ups, spend, the approval rate, declines by reason and by kind of shop, late cases, referral payouts due and anything stuck with the issuer.
2. A balance correction above $250, releasing a held deposit and any tier rule change wait under Second Admin for another Admin. The Admin who asked cannot approve.
3. Referral payouts go into referrers' card balances by themselves after the refund window, always within 14 days. Finance gets a to-do 2 days before any unpaid one is due.
4. Under Tiers and rules propose tier changes (a new version from a date, listed on the transparency page), choose which kinds of shop earn no points, and edit the decline messages.

## Referral safety, broadcasts and physical cards {#cards-growth}
> blurb: Held referrals, the leaderboard, team broadcasts and physical card orders.

1. A referral earning between two people who share a device, a funding wallet or a payout card is held, never paid by itself. You get a to-do, a push, a bot message and an email. Under Referral payouts press **Release** to pay it after review, or void it.
2. Leaderboard lists only the cardholders who opted in, under the names they chose, with earnings as a range.
3. Broadcasts: pick the audience, write the message, preview the exact text and the number of people, then press **Ask a second Admin to approve**. Another Admin approves it under Second Admin; it goes out slowly to people who switched news on. Three a day at most. In the bot, /a_broadcast does the same.
4. Physical cards: each order moves ordered, engraving (Vault only), shipped with its tracking number, delivered. Press **Open the address** to see where to send it; every opening is in the audit log, and the address is deleted 90 days after delivery.

## Social {#social}
> blurb: The monthly calendar, approvals, publishing, paid requests and results.

1. Open **Social**, then **Monthly plan**. On the 20th next month's posts are written for each channel and approvers are told. Edit each post, write it again, approve it or set it aside. An approved post moves to the approval queue.
2. Each post shows exactly what each channel will show: the character count, the disclaimers added for you and any linter finding. Press **Approve this text** or **Ask for changes**. Editing an approved post sends it back to review. Fees, rewards, promotions and giveaways need a second approval from the owner or the compliance role.
3. A post that was not approved before its time does not post: it becomes missed and you are told.
4. TikTok posts are tasks to post by hand until TikTok's audit passes: follow the checklist, then press **Mark as posted** with the link.
5. Under Channels see each channel's state and press **Pause all scheduled posts** during an incident (/a_social_pause in the bot). A major outage on the status page pauses posting by itself.
6. Paid requests: a boost or an ad is a record for the team. A second Admin approves it and a person runs it in the platform. Never the UK, EU or Australia.
7. Results shows each channel's numbers, the top 5 posts, **Sign-ups per post** and why next month's mix moved. Every post link is tagged, so a sign-up and a first top-up count for the post whose link the person first came from.
8. An image or video post stays blocked until its file is added: open **Add the file** on the post, pick a JPEG, PNG or MP4 and press **Upload**. The size and length limits are in Settings. The file is private; each platform gets a link that stops working within the hour. A new file sends an approved post back to review. **Remove the file** blocks the post again.
9. Open **Inbox** for the comments and DMs from every channel. Basic questions (fees, getting a card, top-ups, rewards, official or not) get a ready answer that says it is an AI reply. A message about someone's own balance, card or account is never answered by AI: it waits here with the time left to reply. Write the answer and press **Send the reply**, or press **No reply needed**. Switch the automatic answers off in Settings if you ever need to.

## Issuer simulator {#simulator}
1. Open **Cards**, then Issuer simulator. It works only with the test issuer, on staging or a developer machine, never in production.
2. Pick a cardholder and an event (a payment, each decline, a settlement, a refund, a chargeback step, a 3DS check, shipping, an issuer freeze, an issuer fee, out of order, a replay or a deposit) and press **Send**. The events go through the real webhook, so the whole platform is tested.

## Status page {#status}
1. Open **Status page**. Checks run every minute and open or close incidents by themselves.
2. Open an incident or post an update; it shows on the public status page at once. In the bot, /a_incident does the same.
