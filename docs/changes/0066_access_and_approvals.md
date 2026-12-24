# 0066: access and approvals (REQ-076)

- **Two people for money (H5).** Corrections and concierge refunds are added up over 24 hours, per Admin and per cardholder, before the limit is checked, so a big one cannot be split. A setting that moves or guards money (`pb.setting.money`) waits for a second Admin, so nobody switches the limit off alone. One open request per deposit, setting and refund. The approver sees old and new values (`diff`) and who it is about. A held deposit is released at the stored market rate or close to it.
- **Settings (B4).** Each has a range, a list of choices or a form (`lo`, `hi`, `whole`, `choices`, `pattern`, `hint`). The settings page shows them. Seeded values are all inside.
- **To-dos.** An Admin's to-dos show only to Admins, and one that stands for open work cannot be ticked off before the work is done.
- **Closing an account (B1).** Refused while money, holds, top-ups, disputes, cases or referral pay are open, each named. Closing ends the cards at the issuer. An Admin can open the account again (`cardholder_reopen`).
- **Partners, promo codes, redirects, team.** Admins of a business can be removed, a business paused; an end date counts to the end of that day in Toronto; a redirect loop is refused. The super admin sets who approves social posts, who does compliance and how a person works. Ten wrong second-step codes in 15 minutes lock the second step for 15 minutes.
- **Concierge money.** Paying from the card balance makes the invoice and the partner's commission; a refund takes both back, in the books too. A payment for a closed or paid order is kept, with a to-do and the new email `concierge_payment_extra`.
- **Sign-in links.** No account is made before the link is used. The page behind a link changes nothing until its button is pressed, and a browser that did not ask for the link is warned. Limits count per address and network, and a known browser has its own count. The app solves a bot check first (`GET /api/m/v1/auth/challenge`).
- **Proof before a change.** Email, password, Telegram and passkeys change only after the PIN, else the password, else a sign-in of the last 15 minutes (`ch_prove`). A change of email waits 24 hours; the old address gets a link that stops it; money waits too. Applied by the tick job `email_changes`.
- **PIN.** Weak PINs are refused. A forgotten PIN is reset by email link or recovery code; money then waits 24 hours.
- **Sessions.** Named by browser and country, each can be signed out alone. A new device raises an alert by bot, email and push with a "Not me" button.
- **Recovery codes.** New ones have 80 random bits and are used with the account name. Old codes still work, with the name.
- **Telegram.** The bot shows three numbers and the person taps the one on the page. An empty account of a Telegram user can be joined to the account that asks.
- **Passkeys.** For cardholders to sign in, for the team after the password (`pb.passkey`, ES256 and RS256, checked with node:crypto).
- **Who is asking (S6).** Bug reports, Guide me and the academy take the session, never a person's id (`staff_call`, `ch_guide`).
- Between the migration and the new image (about a minute) the old image still signs people in by email, password and Telegram. A recovery-code sign-in, bug reports, Guide me and the academy need the new image.
- Test: db/tests/66_access.sql. Schema marker 0066.

## For staff
- **Settings** show the allowed values. Settings about money wait for a second Admin under Cards, **Second Admin**, with old and new side by side.
- **Close this account** says what is still open. A closed account can be opened again.
- **My passkeys**: use your finger, face or device PIN in place of the authenticator code.
- **Concierge**: remove an admin, pause a business, refund an order paid from a card balance.
