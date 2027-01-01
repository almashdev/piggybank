# 0132: emails and leads (REQ-150)

- **Welcome:** the first sign-in of a new account sends one email and leaves one update.
- **Left unfinished:** one reminder for a card not made, a top-up not paid and a question not answered, by day, after `remind_unfinished_hours` (24, 0 is off). It looks back three days, so nothing old is sent on the first run. The card reminder waits while the card issuer is off.
- **Concierge:** the business can ask up to three questions (`biz_answer`, table `pb.concierge_ask`) and give a reason when it declines. The cardholder answers on the site, in the app or in the bot. Its words are refused for a link, a wallet address, a card secret or an identity document; streets, file names and order numbers pass.
- **"Nothing was charged"** is said only before a price existed. After that a payment may be on its way, so the message asks the person to write to us.
- **Nobody answered:** the business hears about a waiting request after 4, then 12, then 24 more hours, by day; then the Admins once. A lead from a form without an owner is brought up again after 30 minutes, then 1 and 2 hours, by day, one alert for all.
- **Chat:** an email or Telegram name, both optional. The email makes a lead. An answer not seen after five minutes goes to the email (`/#chat` opens the chat).
- **Gone quiet and joining leads:** both only when a person presses; an agent is refused. One follow-up for each lead, ever, with the postal address, a stop link (STOP in Telegram) and no send after a stop. Quiet means: our last real message is older than theirs. Joining keeps the furthest status; the audit log has what moved, the note has the words.
- **A typed address proves nothing:** the pane beside a chat no longer opens the cardholder behind an address typed in a form. It says "address not confirmed".
- **The cap is for what a form sends by itself.** What a person wrote or pressed is not counted. Chat answers over four a day wait and go together.
- **Referral partners** get an email when a commission is marked paid.
- **Addresses nobody has proven:** five emails a day to one address, `unproven_mail_per_day` (200) to all of them. No name or words typed in a form stand in an email to such an address any more (`lead_welcome`, `job_application_received`).
- **Bounces** count only for an address we wrote to (`email_bounced`).
- Job: `follow_ups`, every five minutes (`app.job_follow_ups`). Rollback: the older image keeps working; it does not call the new functions and `biz_decline` stays.
- Left for later: one inbox for mail that comes in, booking a call, lead waves, choices per notice, entering payments by hand. The automatic chat answers stay behind their switch, which is off.
- Test: `db/tests/99_zzzzzz_emails_and_leads.sql`.
