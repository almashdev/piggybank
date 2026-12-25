# 0084: the findings of the fresh review (REQ-075, REQ-076, REQ-079, REQ-083)

Access
- The first PIN and the first recovery codes ask for a proof like every other sign-in setting: the password, or a sign-in of the last 15 minutes. Before, a stolen session could set a PIN and then change the email address.
- A recovery sign-in removes the passkeys, the password, the PIN, open reset links and open sign-in links. "Not me" in the bot removes the passkeys and the open sign-in links.
- One address gets up to 30 sign-in links an hour (it was 10, and four strangers could use them up). The limit per network stays.

Money
- One open request for each balance return, like the other approvals.
- Waiting deposits are looked at in turn (`fund_deposit.checked_at`), so 20 stuck ones no longer hold up every newer one. The chain hash and the provider's id travel with them, and the screening gets only a hash that is on a chain. Without one the deposit waits.

Messages
- A Telegram message is claimed by one sender (`tg_message.claimed_at`). It is offered again after a failure, or after 5 minutes when the sender died.
- The one-time code behind a bot link is no longer kept in the conversation the team reads: it shows `/start`.
- Emails the database asks for (`comms_mail`, `card_mail`, `staff_mail`) are marked as sent after they are in the outbox (`app.mail_queued`), not when they are read.

Deletion
- Money that is held for a payment stops an erasure, like a balance does.
- What the role agents stored about the person is erased, with the to-dos and alerts of their chats.

In the code, same review: one account that cannot be erased no longer stops the ones behind it; the look at a backlink page cannot be made to run for minutes; every upload route stops reading at its limit, also when the caller does not say how long the body is.

New columns: `fund_deposit.checked_at`, `claimed_at` on `tg_message`, `comms_mail`, `card_mail` and `staff_mail`. New function for the server: `app.mail_queued`.

Test: db/tests/84_review_fixes.sql, db/tests/80_account_deletion.sql, src/lib/server/body.test.ts, src/lib/each.test.ts, src/integrations/link-check, src/integrations/funding.
