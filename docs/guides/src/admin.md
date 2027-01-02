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
| **Overview** | Seven lights: issuer, top-ups, Telegram, email, jobs, books and social |
| **Settings** | Wording, limits and switches, with search. The website saves a group at once, the phone app saves each setting |
| **SEO and facts** | Facts with their sources, coins and networks, redirects |
| **Emails** | The catalogue and the outbox |
| **Concierge** | Businesses, widget origins, receiving addresses, requests |
| **Tax, codes and invoices** | Tax rules, promo codes and invoices |
| **Accounting** | The books: trial balance, profit and loss, GST/HST return, what partners are owed |
| **Bills and rates** | Supplier bills, bills that repeat, invoices we send, recorded payments, daily exchange rates, comparing with statements |
| **Profit** | What each cardholder and each sign-up month earns |
| **Licensing** | Each licensee: plan, keys, invoices and domain |
| **Transparency** | The monthly balance statement and changes of terms ahead |
| **Staff alerts** | Which role hears about what, and quiet hours |
| **Telegram bot** | The bot's profile and the groups it looks after |
| **Growth desk** | Jobs of the week, links, community posts and channels |
| **Staff agreements** | Who has signed the staff agreement |
| **Referral partners** | Partners, their rates and payouts |
| **Campaigns** | Marketing emails |
| **Usage** | The last 30 days |
| **KPIs** and **Reports** | The key counts, and the last 30 days day by day |
| **Careers** | Roles, applications and interviews |
| **Documents to sign** | Write a document here, send it, get the signed PDF back |
| **PDFs to sign** | Upload any PDF, place the fields, send it to one or more people |
| **Saved replies** | Ready answers for the inbox |
| **Investors** | People, documents and updates of the investor portal |
| **Prize game** | The prizes of the cookie jar game, and redeeming codes |
| **Health and owner steps** | Background jobs and what the owner still has to do |
| **Self-healing** | What the site fixed by itself, what needs you, the fix library and site errors |
| **Agents** | One agent for each staff role: the switch, extra instructions and what each run did |
| **Audit log** | Every sensitive change, by person |

## Accounting {#accounting}
1. Open **Accounting**. Every concierge invoice, referral commission and commission payment is posted by itself within a minute, once, on its Toronto date.
2. Pick a view (**Trial balance**, **Profit and loss**, **Balance sheet**, **General ledger**, **GST/HST return**, **Payouts owed**, **Manual entries**), set the dates and press **Show**. **Download CSV** and **Download PDF** give the same tables to your accountant.
3. Under **Manual entries**, write an entry for what the site does not post (a bank fee, GST/HST paid on a bill, a remittance). Debits must equal credits. An entry is never changed: use **Reverse it** with its number.
4. When a month has ended and matches your records, close it under **Close a month**. On the 1st you get an email titled Books for the month.

> Good to know: The phone app has the same views, with the PDF and the CSV of each one.

## Bills and rates {#books}
1. Open **Bills and rates**. Add a bill or a receipt with its file, amount and tax. Another Admin presses **Approve**, then you press **Mark as paid**.
2. The books are kept in one currency. Add the rate of a day and press **Save the rate**, or choose the Bank of Canada as the source. A to-do says which day is missing; entries wait until it is there.
3. To check an account, type the balance on its statement and press **Compare**.
4. The card business is posted once a day, after the day is over.
5. A bill that comes every month or every year: open **Repeating bills**, fill it in once and press **Save the repeating bill**. Another Admin approves it. Then each bill is in the books on its day by itself, and a to-do asks you to pay it and to add the receipt. The page shows the next day. **Stop** ends it; the bills that came stay.
6. To invoice a company or a person who is not a licensee, open **Invoices we send**. Write the lines, the tax, the currency and the due date and press **Save as a draft**. Say how to pay: choose a coin, or write it in your words; without it the invoice cannot be sent. Look at the PDF, then press **Send it**: it gets the next number and goes out by email with the PDF. A sent invoice is never changed: press **Cancel the invoice** and send a new one.
7. When the money arrives, press **Record a payment** and enter its reference. An invoice paid in crypto to one of our addresses marks itself as paid when the exact amount arrives. A late one is marked **Overdue** and makes a to-do.
8. Money that came another way for an order, a licence invoice or an invoice we sent: open **Payments** and press **Record a payment**. Choose what it is for, the amount, the day, the reference and why. It sends no money. One payment for several: press **Split it over one more** and give each its part; an empty last amount takes the rest, and its box shows how much. A part payment leaves the rest due, and the same reference is counted once.
9. A payment typed by mistake: open **Payments**. **Correct, move or split it** puts the right one beside it, also on another order or invoice. **Take it back** is for one that never happened. Both keep the old entry and your reason.
10. What one Admin records, corrects and pays out alone is added up over 24 hours. Above the limit, and always when a currency has no rate today, a second Admin approves it first; the message says which. Until then the payment stands in **Payments** and on its invoice or order as waiting, with a link to **Approvals**.

## Profit {#profit}
1. Open **Profit** to see income, costs and margin per cardholder and per sign-up month.
2. A minus means the person costs more than they bring. Look at the points and the referral pay first.

## Licensing {#licensing}
> blurb: Other businesses that run the concierge under their own brand.

1. Add the business on **Concierge** first. It then shows on **Licensing**.
2. Open **Brand and plan** and set the name it shows, the monthly fee and the domain its emails come from. Press **Save**. A super admin marks the domain as verified.
3. Its website needs a key: say what the key is for and press **Make a key**. The key is shown once. **Switch off** stops one at once.
4. The invoice is made every month and paid in crypto. Reminders go out by themselves, and a late one is marked. Paid another way? Press **Record a payment** on the invoice. While a part of it is paid it cannot be cancelled: move or take back that payment first.
5. Let a business book a call before it buys: open **Settings**, Licensing, and enter the hours, such as Mon-Fri 10:00-12:00, in Toronto time, and the link of your video room. **Book a call** then shows on the licensing page and in the app. Empty one of the two and it goes. You also set how long a call takes and how late it can be booked. Calls already booked stay.

> Important: A licensee sees only its own offers and orders. It never sees a cardholder's email.

## Where leads come from {#lead-dashboard}
1. Open **Leads**, then **Dashboard**. Choose today, 7, 30 or 90 days, or all time.
2. Each source shows the people, the accounts they made, the cards they got and the money. The welcome prize game has its own table.
3. Compare two ranges before you decide. A source with three people says nothing yet.

## The welcome prize game {#game}
1. Open **Prize game**. Write a prize you will honour and its weight, and press **Add prize**. The chance is its weight divided by the total of all weights.
2. A visitor guesses how many cookies are in the jar, then sees the prize. The draw is made on our server; the guess changes nothing. The code comes by email.
3. When a person brings a code, type it under Redeem a code and press **Mark as used**.

## Transparency and terms {#transparency}
1. Open **Transparency**. Publish the month: balances, points, what is held, who checked it and the document.
2. A setting or tier change that is worse for cardholders is announced and starts 60 days later by itself. It is listed there; **Cancel the change** stops it.

## Staff alerts {#staff-alerts}
1. Open **Staff alerts**. For each kind of event choose which role hears by email, push or Telegram, and the quiet hours. Press **Save**.
2. How long a person may wait for an answer is in **Settings**, under reminders: 60 minutes until the urgent alert to the team, 4 hours until the email to you.

## The Telegram bot and groups {#telegram}
1. Open **Telegram bot**. **Set it now** writes the commands and the profile to Telegram; it also happens by itself after an update.
2. To add a group: connect your own Telegram account, add the bot to the group yourself and make it a group admin. Welcome text and limits are set per group.

## Staff agreements {#agreements}
1. Open **Staff agreements** to see who has signed the current version. The academy stays closed to a team member until they sign.
2. To ask everyone to sign again after changing the wording, change the staff agreement version in **Settings**.

## Settings {#settings}
1. Open **Settings**. Pick a group, or type a word under Search settings, for example fee.
2. Change what you need. Each changed field is marked. Limits stand under the field.
3. How soon people hear from us is here too: under reminders, the hours until we remind someone of a card, top-up or question left unfinished (0 is off). Under leads, the minutes a new lead is on offer to one person, the minutes until everyone and the Admins hear of it, the minutes until a claimed lead that nobody answers goes back to the team, and the days until a lead has gone quiet. Under reminders too, the hours the morning and the evening summary of the team go out. Under usage, the most emails a day to addresses nobody has proven yet.
4. Press **Save all** once. **Undo** puts the fields back. A setting about money waits for a second Admin, who sees the old and the new value under **Approvals**.
5. Under **Lead interest points**, set how much each action on the site counts toward a lead, and press **Save**.

## Read the health lights {#lights}
1. Open **Overview**. Green is good, amber is worth a look, red needs a fix.
2. Press a light to open the page behind it. Each light says when it last heard something.

## Facts and search {#seo}
1. Open **SEO and facts**. Every fact on the site has a value, a source and the day it was checked.
2. Fill Add or update a fact and press **Save fact**. **Remove** takes one off.
3. Keep redirects with **Save redirect**.
4. With Google Search Console connected, the page shows the words people searched and which pages need new text.
5. Every page of the site is offered to Google, Bing and Brave by itself. The tiles show how many coin and place pages Bing has been told of and how many changed pages still wait. The setting "Pages told to Bing in one day" in **Settings** holds the pace; 0 stops it.
6. When Google reads far fewer pages than before, or Bing refuses our notices three times in a row, a to-do opens and says what to check.
7. When clearly fewer people come from Google than a week or four weeks ago, one to-do says from what to what. Small moves say nothing. A to-do also opens when an AI answer no longer names us.
8. The list Facts still missing names what the search pages cannot say yet, such as the card network. Pick one and the form opens with its name filled in. One to-do on Today points to this list until it is empty.

8. A coin or network that is paused for top-ups leaves every public page, the sitemap and the answers at once. Its own address says that it is paused and links to what is open. It comes back by itself when top-ups open again.

> Important: A fact without a source is never published. Never write a fee or a limit the card issuer has not confirmed.

## The concierge {#concierge}
1. Open **Concierge**. Add a business and press **Add**, then **Add admin** for its admin's email.
2. Set the sites that may embed the widget and press **Save origins**. **Remove** takes an admin off a business. **Pause this business** hides its widget and offers at once; **Open it again** brings them back.
3. Set a receiving address for each token and network and press **Save address**.
4. A person paid an order another way? Press **Record a payment** on the request. A part payment keeps the order open with the rest due; the full amount makes it paid and the invoice follows.

## Money {#money}
1. Open **Tax, codes and invoices**. Add a tax rule and press **Save rule**.
2. Add a promo code with its percent off, uses and last day, and press **Add code**.

## Campaigns and partners {#campaigns}
1. Open **Campaigns**. Write the email, choose who gets it and a send date, and press **Save draft**. **Send a test to me** shows it in your own inbox. After **Approve for its send date** it goes out at 10:00 Toronto time on that day. **Stop sending** stops a campaign that is going out; **Discard** drops a draft.
2. **Holiday greetings**, on the same page: one short email on each holiday to cardholders who ticked the news box, with a few points for people who use their card in a country you allow. At the top, **Who gets what today** counts who gets points and who gets words only. Points go only to people we know are in a country on the list, which starts with Canada. Somebody whose country we do not know, or who signed in from another country in the last 90 days, gets an email that does not name points. Press **Change the countries** to change the list, and check the promotion rules of a country before you add it. It is off at first. To start, enter the postal address in **Settings**, open Change the gift, tick **Send a greeting on each holiday** and press **Save**. A change of the points waits for a second Admin. **Edit** changes the words or the day of one holiday, or stops it. Nothing goes on a day a campaign goes.
   The team gets its own short greeting on nine big holidays, without points. Switch it off in **Settings**: **Send the team a short greeting by email on the big holidays**.
   Nobody gets two such emails within two days. A campaign waits for the people who just had another one and goes on by itself; when its holiday is over or its promo code has ended, the rest get nothing. Who had a campaign in the last two days gets no greeting, only its points.
3. Open **Referral partners**. Press **Add partner** with a name, link code and rate. Send a commission first, then press **Mark paid** and enter the reference of the transfer. The partner sees it on their page and gets an email with the reference.
4. To pay everyone in one go, open **Pay the partners**, choose the day up to which you pay and press **Make the list**. Above the limit for one Admin (24 hours added up), or when a currency has no rate today, a second Admin approves it. Send each transfer yourself, press **Mark as paid** and enter its reference. Each partner has a statement as a PDF. **Stop this list** puts what is not paid back to owed.

## The team {#team}
For a super admin: open **Team**.
1. Fill Invite and press **Invite**. The role growth sees the growth desk, social and visitors, and nothing about cardholders. **Support and Growth** gives one person both: both menus, both kinds of alerts, one summary.
2. To change what a person may do, press **Change role**, choose the role and confirm. The person is signed out everywhere and signs in again with the new role. You cannot change your own role, and the last super admin cannot be removed.
3. **Suspend** ends a person's access at once; **Reactivate** gives it back.
4. A person who lost their second sign-in step: press **Reset second step**.

## Health and owner steps {#health}
1. Open **Health and owner steps**. Owner steps still open are listed; press **Mark done** when one is done, **Undo** if not.
2. Jobs that failed are listed first, with the reason the provider gave. Each one tries again by itself. **Last had work** says when a job last did something: a job that runs well and never has work may be cut off. A job that failed stays on the list until it runs well again.
3. The job page watch opens our main pages every hour. It fails when a page carries a script that is not ours or a security header changed. Look at it the same day: such a script can read what people type.
4. Every night after 02:00 the site opens its own public pages, slowly, as a visitor does. **Public pages at night** lists what it found: a page that does not answer, has no title or not one main heading, hides from search engines, is slow, or has a broken link. Each new problem is one To do. No phone rings at night: after 8:00 one alert sums up what is new. A To do closes by itself the night after it is fixed. In **Settings**, Search, you set how many pages a night, and 0 stops it.
5. Bug reports have their own page: press **Open bug reports**. In the phone app you open a report there too, see its pictures and set its status.

## Self-healing {#self-healing}
> blurb: What the site fixed by itself, and what needs you.

**Self-healing** shows what the site fixed by itself and what it could not. A scheduled job that failed stays on the list until it works again. **Needs you** lists each problem no fix cleared, with what was tried. Fix the cause, then press **Resolve** with one line on what fixed it, or **Save as fix** to add the fix to the library so the site runs it next time. A fix that fails 4 times in a row switches itself off and is tried again after 7 days. Once the cause is fixed you can switch it on yourself sooner; one you switch off stays off. Money is never fixed automatically: a card top-up, the ledger, a payout or a concierge payment always comes to you. It also shows if search engines met errors on our pages in the last 24 hours, and if Google suddenly reads far fewer pages than in the weeks before. When a team page opened slowly yesterday, one to-do on Today names it; what slow means is a number in **Settings**, under General. Below the fixes, **Site errors, last 3 days** lists the real errors of the site's own code, with no names, addresses or numbers.

## Agents {#agents}
> blurb: Switch an agent on or off, read what it did, and what it can never do.

1. Open **Agents**. Each staff role has one agent: Support, Growth, Admin and Super admin. Each starts off, and each line says what is still missing: its key, or its academy.
2. Press **Switch on** when it is ready. **Switch off** stops new work at once.
3. Under Extra instructions write what the agent of that role must know this week, and press **Save**. Do not write prices there: it reads them from the settings.
4. What the agents did lists each run with its steps and its result. **Needs a person** means that you or the team must act. **Run again** starts it once more, **Cancel** stops one that waits. Under a conversation you can also write what you decided, so the agent tells the person, or press **Only a person writes to them**.
5. **What the agents changed** lists each change with a link to the record and what it was before. **Undo** puts it back once. Without a button the line says why: a message is already sent, a note stays, or somebody changed the record since.

The Support agent answers people. The Growth, Admin and Super admin agents only prepare: they show you the text or the change, and you do it.

Every fee, price and minimum in an answer must be the current value of that same fee in the settings, and every link must go to our own site: the database refuses the rest. It also refuses an answer that asks for an identity document or promises that somebody stays unknown. A long code, such as the reference of a transfer, shows as (hidden) to an agent. The record itself keeps it, so open the record when you need it.

> Important: An agent has no way to move money, change a card, a balance, a limit or a setting, decide a case or give access. Lost money, a blocked card and fraud always go to a person as an urgent To do.

## Emails to you {#emails-to-you}
> blurb: Which staff emails come at once.

Staff emails to an Admin come in one daily email at 07:00, except the kinds you set to come at once (at most 3 an hour). Set each kind under **Settings**, **Emails to you**: at once, daily email or off. Security codes, legal notices, pay and receipts always come at once.

## Close or open an account {#close}
1. Open the cardholder, then **Account actions**. **Close this account** says what is still open, such as a balance or a dispute. It is refused until that is settled.
2. A closed account is erased 30 days later. Until then you can stop it with **Open this account again**.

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
2. A balance correction, a refund or a returned balance above $250, releasing a held deposit and any tier rule change wait under **Approvals** for another Admin. Corrections and refunds of one day are added up. The Admin who asked cannot approve.
3. Referral payouts go into referrers' card balances by themselves after the refund window, always within 14 days. Finance gets a to-do 2 days before any unpaid one is due.
4. Under Tiers and rules propose tier changes (a new version from a date, listed on the transparency page), choose which kinds of shop earn no points, and edit the decline messages.

## Referral safety, broadcasts and physical cards {#cards-growth}
> blurb: Held referrals, the leaderboard, team broadcasts and physical card orders.

1. A referral earning between two people who share a device, a funding wallet or a payout card is held, never paid by itself. You get a to-do, a push, a bot message and an email. Under Referral payouts press **Release** to pay it after review, or void it.
2. Leaderboard lists only the cardholders who opted in, under the names they chose, with earnings as a range. Once a month you get a to-do to approve the prizes; a prize shows a warning when friends share a device or a card with the winner. A prize above the limit for one Admin, and any change to the prize amounts, waits for a second Admin under **Approvals**, on the website and in the app.
3. Broadcasts: pick the audience, write the message, preview the exact text and the number of people, then press **Ask a second Admin to approve**. Another Admin approves it under Approvals; it goes out slowly to people who switched news on. Three a day at most. In the bot, /a_broadcast does the same.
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
8. An image or video post stays blocked until its file is added: open **Add the file** on the post and choose a JPEG, PNG or MP4. It is sent while you carry on. For a carousel, open **Add more files** and choose the others at once, in the order they show. The size and length limits are in Settings. The file is private; each platform gets a link that stops working within the hour. A new file sends an approved post back to review. **Remove the file** blocks the post again.
9. Comments and direct messages that need a person are in the **Inbox**, with the time left to reply. Basic questions get a ready answer that says it is an AI reply; read those under **AI answers**. A message about someone's own balance, card or account is never answered by AI. Switch the automatic answers off in Settings if you ever need to.
10. To approve a week in one go, tick the posts in the calendar and use the bar that appears. In the app, press **Approve several**. Every post is still approved for its exact text.

## Issuer simulator {#simulator}
1. Open **Cards**, then Issuer simulator. It works only with the test issuer, on staging or a developer machine, never in production.
2. Pick a cardholder and an event (a payment, each decline, a settlement, a refund, a chargeback step, a 3DS check, shipping, an issuer freeze, an issuer fee, out of order, a replay or a deposit) and press **Send**. The events go through the real webhook, so the whole platform is tested.

## Status page {#status}
1. Open **Status page**. Checks run every minute and open or close incidents by themselves.
2. Open an incident or post an update; it shows on the public status page at once. In the bot, /a_incident does the same.

## Interviews {#interviews}
1. Open **Careers**. Under Applications press **Invite**, choose the day, the time in Toronto and a video link or place, and press **Send the invitation**. The person gets an email with the entry for their calendar, and one more the day before. **Add to calendar** puts it in your own.
2. To change it, open **Move or cancel it**. The person is told each time, and the entry in their calendar moves or goes.
3. After the talk, write your notes, choose the result and press **Save the result**.

> Good to know: In the phone app you invite, move and cancel interviews too, and write down the result.

## Documents to sign {#documents}
1. Open **Documents to sign**. Write a document once and press **Publish**. A field in double braces is asked for each time you send it.
2. Choose the document, fill in the person and the fields, and press **Send to sign**. The person gets a private link that works for 14 days.
3. When they have signed, press **Signed PDF**. It holds the text, the signature and a certificate. **Withdraw** stops a link that is still open.
4. Is the document a PDF already? Use **PDFs to sign** in the team menu. Support and Growth use it for their own desk, and you see every desk. How it works is in the team guide.
5. In **Settings**, Team, you choose how long a link works and how many of these emails one person may send in a day.

## Saved replies {#replies}
1. Open **Saved replies**. Add a topic and a text and press **Add reply**. The team can pick it in the inbox at once.
2. Never put a promise in a reply that the terms do not make.

## Townhall {#townhall}
1. Open **Townhall**, then **Plan a townhall**. Set the day, the video link and the agenda and press **Plan it**. **Add to calendar** puts it in your own calendar.
2. After the call open **Edit, or add the notes**, write what was decided and set the status to done.

## Lists and exports {#lists}
1. A list with 8 rows or more has tools above it. Type in **Find in this list** to keep only the rows with those words.
2. Pick a value in a filter, such as Status. The number beside each value says how many rows have it. **Show all** clears the filters; they stay on this device until you do.
3. Change the order with the last box: **Newest first**, **Oldest first**, **A to Z** or **Usual order**. The site remembers it for you, on every device.
4. A long list opens with 50 rows. Press the line at the foot, such as Show 20 more, for the rest. In a long drop-down list, on the site and in the app, type part of the name to find a choice.
5. To do, Leads and Cardholders have search, filters, sorting and pages of their own. **Save this view** keeps a filter for you, and **Export CSV** downloads the rows you filtered. Every export is in the audit log.
6. **Good to know** under the title of a page holds its rules.

> Good to know: When the line above a list says that only the first rows are loaded, older ones exist. Accounting and the reports keep their rows as they are.

## Investors {#investors}
1. Open **Investors**. Add a person with their name and email; they get a link to the portal.
2. Upload a document under its section. A new version keeps the old one, and investors get an email.
3. The business plan, the forecast template, the feature deck and the pitch deck are written on the site: read them under Investor deck. Numbers nobody has confirmed say to confirm.
