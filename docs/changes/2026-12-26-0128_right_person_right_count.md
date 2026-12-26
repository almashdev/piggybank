# December 26, 2026: website and app the same, the right person and the right count (REQ-091)

Every page of every role was opened on the website and in the app side by side at phone width (visitor, cardholder, support, growth, Admin,
owner, partner business, investor), and every kind of button was pressed once by five roles on a test copy.

**Database (0128)**

- A To do shows only to a person who can do it: bug reports, privacy and growth jobs are not for support, nobody sees their own request
  for a second person, and only the owner sees the To do for a receiving address. The menu, Today, the list, the phone badge and the
  morning email count the same way (`app._todo_for`).
- An account with a paid physical card that was not sent yet cannot be closed or deleted. Before, the fee was kept and the card was never sent.
- The growth role reads the townhall. A post says why the reader cannot approve it. Quiet hours that start and end at the same time,
  a wrong entry number and a reminder inside its waiting time are answered in plain words.

**App**

- New: books, profit, documents to sign, licensing, saved replies, bot settings, growth desk with campaigns, townhall, passkeys.
- Today is the work list, the Inbox holds every channel, conversations have Send and next, a lead can get an email.
- Public pages: live cost calculator, the three card designs, coin search, the glass pig game and the free game Right network. On an
  iPhone the prize game stays off and only the free game shows.
- A card on its way was treated as usable, so "Activate my card" never came. Fixed.
- Money, signing, uploads and interview emails use the website's own server code (`src/server/bills.ts`, `esign.ts`, `interviews.ts`,
  `lead-email.ts`, `ledger-file.ts`), so there is one rule for both.

**Website**

- Times are Toronto time everywhere (they were UTC in the team portal), also the weeks of the social calendar.
- Buttons that were always refused are gone or say why first. A bill cannot be approved by the Admin who added it, unless it is the owner.
- The status page shows no green bar for a part with no recent check.
- Next.js 16.5.3 and kit 0.108.0.

**After the review:** the app's sign-up for status emails has a limit per caller; a long public note is refused, never dropped; a card in the
post says it is on its way; on an iPhone a button to the games page promises no prize; an email to a lead counts as a send on a slow line.

**Simulator walk:** the phone's own keyboard stays on the screen while a test types, and the photo picker's tick is pressed by its place.

Migration 0129 publishes the changed guide text. After a rollback the older image still works.
