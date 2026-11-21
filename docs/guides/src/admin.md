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

## If something goes wrong {#problems}
> kind: reference

| Problem | What to do |
| --- | --- |
| Cardholders see no card data | The card service is not answering or not connected yet. Check **Health and owner steps**. |
| A campaign went to the wrong people | Press **Stop sending** on **Campaigns** at once. |
| A widget does not load on a business's site | Add that site to the allowed origins on **Concierge**. |
| A staff member is locked out | **Reset second step** on **Team**, or **Reactivate** if suspended. |
| A setting change broke something | Find the old value in the **Audit log** and set it back. |
