# 0072: the team's desk (REQ-080)

- One reader for waiting work (`app._desk_threads`, `app._work_list`): Today, the inbox, the menu counts and the dashboard count the same people. It covers Telegram, website chat, support, cases and social; before, "Unanswered" left out four of the five.
- Lead interest halves with time (`app._leads_cool`, every 15 minutes) and every lead says why it is hot.
- Bulk actions run row by row through the same door entries as a single action, so every rule still holds and each refusal says why. A social approval in bulk carries the hash of the text that was read.
- Settings saved together; a refused one saves nothing. Saved replies, saved views, staff notes on a cardholder, interviews, townhalls, a health strip.
- Documents to sign (kit e-signature tables adapted to this team): published versions, private links, a chained signature record, a signed PDF.
- A referral commission is marked paid only with the reference of the transfer.
- The staff search finds a case number, a dispute, the hash of a top-up or a concierge payment and the last four digits of a card.
- The books call account 1000 "Money on its way to the bank"; the owner step for a second email provider is gone.
- Security: new tables have row level security and no browser access; new functions are `SECURITY DEFINER` with a fixed search path. The ten e-signature functions are granted to the server by name.
- Backward compatible: patched functions keep their signature; the previous image runs on this schema, except that it cannot mark a commission paid (it does not ask for the reference).
- Test: db/tests/72_team_desk.sql, the smoke run (tests/lint/portal-crawl.mjs opens every staff and Admin page for each role). Schema marker 0072.

## For staff
- **Today** is one list of everything that waits, in the order to do it, with the action on the row.
- One **Inbox** for Telegram, website chat, support, cases and social. The old addresses still work.
- Saved replies, drafts that are kept, and **Send and next**.
- The cardholder page has six tabs, and notes only the team sees.
- Press / to search from any page: a person, a case number, a transaction, the last four digits of a card.
- **Hot** leads say why they are hot, and cool down with time.
- Tick several leads, to-dos or posts and finish them together. Keep a filter with **Save this view**.
- **Townhall** shows the next team call and the notes of earlier ones.

## For Admins
- Seven health lights on the overview.
- Settings with search and one save.
- Interviews with an invitation by email, documents to sign with a signed PDF, saved replies.
- Money and public actions say what will happen before they ask you to confirm.
