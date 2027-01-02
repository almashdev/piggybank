# PiggyBank: notification registry

Every email this business can send, from emails/catalogue.json. `npm run check:registry` fails when one has no row here.

- Portals: public site, cardholder account, partners, staff, admin, investor, Telegram bot
- Push: web push (src/app/api/push/subscribe) and FCM
- SMS: none
- In-app: portal updates for cardholders; to-dos and the alert rules at /admin/alerts for staff

## Emails

| Code | Goes to | Category | Moment | Wired in code |
| --- | --- | --- | --- | --- |
| `lead_welcome` | visitor | transactional | A visitor leaves an email on a form instead of opening the bot | yes |
| `game_prize` | visitor | transactional | A visitor wins a prize in the game | yes |
| `job_application_received` | applicant | transactional | Someone applies on the careers page | yes |
| `interview_invite` | applicant | transactional | An Admin plans or moves an interview | yes |
| `interview_reminder` | applicant | transactional | The day before a planned interview | yes |
| `interview_cancelled` | applicant | transactional | An Admin cancels a planned interview | yes |
| `call_booked` | business | transactional | A business books a call on the licensing page, or tries again with an address that has a call | yes |
| `call_moved` | business | transactional | The business or the team moves the call | yes |
| `call_reminder` | business | transactional | The day before the call | yes |
| `call_cancelled` | business | transactional | The business or the team cancels the call | yes |
| `sign_request` | signer | transactional | An Admin sends a document to sign | yes |
| `document_to_sign` | signer | transactional | The team sends a PDF to be filled in and signed: each signer gets a private link | yes |
| `document_reminder` | signer | transactional | A PDF waits for a signature for three days (twice, by itself), or the team reminds the signer, once a day at most | yes |
| `document_signed` | signer | transactional | Everyone has signed a PDF and the signed copy is ready | yes |
| `document_withdrawn` | signer who had signed | transactional | The team withdraws a PDF that somebody had signed already | yes |
| `staff_document_signed` | staff | staff | Everyone has signed a PDF and the signed copy is ready | yes |
| `cardholder_magic_link` | cardholder | transactional | A cardholder asks to sign in | yes |
| `cardholder_support_reply` | cardholder | transactional | Staff reply to a cardholder's support message | yes |
| `cardholder_security_notice` | cardholder | transactional | A password is set, changed or removed, a change of email is asked for or done, or an address is removed | yes |
| `cardholder_email_change` | cardholder (new address) | transactional | A cardholder asks to change their email | yes |
| `cardholder_email_hold` | cardholder (old address) | transactional | A new email address was confirmed and the change waits: the old address can stop it | yes |
| `cardholder_pin_reset` | cardholder (signed in) | transactional | A signed-in cardholder asks to reset a forgotten PIN | yes |
| `concierge_payment_extra` | cardholder | transactional | A payment arrives for a concierge order that is closed or already paid | yes |
| `account_welcome` | cardholder | transactional | Someone signs in for the first time and the account is opened | yes |
| `card_unfinished` | cardholder | transactional | A day after an account was opened and no card was made yet (once) | yes |
| `topup_unfinished` | cardholder | transactional | A day after a top-up price ran out and no payment was seen (once) | yes |
| `concierge_question` | cardholder | transactional | A concierge business asks something before it can send a price | yes |
| `concierge_question_reminder` | cardholder | transactional | A day later the question has no answer (once) | yes |
| `business_request_answered` | business admin | transactional | The cardholder answered the question of the business | yes |
| `chat_reply` | visitor | transactional | The team answered a website chat and the visitor, who left an email, has not seen it after five minutes | yes |
| `mail_reply` | visitor | transactional | The team or the Support agent answers an email somebody sent to us, under their own email | yes |
| `lead_answer` | visitor | transactional | The Support agent answers a lead from a form, and writes up to three more times when nothing comes back | yes |
| `lead_follow_up` | visitor | transactional | A person in the team presses Follow up on a lead that went quiet (once) | yes |
| `form_finish` | visitor | transactional | A person in the team presses Send the finish link on a form left unsent (once) | yes |
| `partner_payout_sent` | referral partner | transactional | A referral commission is marked as paid | yes |
| `concierge_quote_reminder` | cardholder | transactional | A quote is about to run out and no payment was seen | yes |
| `business_request_waiting` | business admin | transactional | A concierge request has waited for a price | yes |
| `review_request` | cardholder | transactional | Some days after a concierge order is paid, once, when it has no review | yes |
| `campaign_test` | staff | staff | A person sends a campaign to themselves as a test | yes |
| `marketing_campaign` | people who agreed to news | marketing | An Admin sends a campaign | yes |
| `holiday_greeting` | people who agreed to news | marketing | On a holiday, once, while an Admin has greetings switched on | yes |
| `concierge_quote` | cardholder | transactional | A business answers a concierge request with a price | yes |
| `concierge_paid` | cardholder | transactional | A concierge payment reaches the set confirmations | yes |
| `staff_holiday_greeting` | staff | staff | On nine holidays, once, while an Admin has it switched on | yes |
| `staff_invite` | staff | staff | The super admin invites a team member | yes |
| `staff_digest_morning` | staff | staff | At 8:00 Toronto time, when something waits for the person: the open items of their own roles, each line opens it | yes |
| `staff_digest_evening` | staff | staff | At 18:00 Toronto time (not on Sunday), when something is still open or was done that day | yes |
| `staff_digest_weekly` | staff | staff | On Sunday at 18:00 Toronto time, in place of the evening one: the numbers of the week and what is open | yes |
| `staff_site_alert` | admins | staff | The health check finds something stuck | yes |
| `staff_site_recovered` | admins | staff | The health check passes again after a failure | yes |
| `cardholder_digest` | cardholder | transactional | A cardholder who chose a daily or weekly digest has held updates | yes |
| `staff_ledger_statement` | admins | staff | On the 1st, once, for the month that ended | yes |
| `staff_job_failed` | admins | staff | A background job fails after a success | yes |
| `card_auth_ok` | cardholder | transactional | A card payment is approved | yes |
| `card_declined` | cardholder | transactional | A card payment is declined (with the reason and the fix) | yes |
| `card_refund` | cardholder | transactional | A refund lands | yes |
| `card_reversal` | cardholder | transactional | A merchant releases a hold | yes |
| `card_low_balance` | cardholder | transactional | The balance goes under the alert the cardholder set | yes |
| `fund_detected` | cardholder | transactional | A top-up is seen on chain | yes |
| `fund_credited` | cardholder | transactional | A top-up is credited | yes |
| `fund_held` | cardholder | transactional | A top-up is held for a check | yes |
| `fund_tier_missed` | cardholder | transactional | A top-up made for a tier arrived but the tier was not bought | yes |
| `fund_rate_moved` | cardholder | transactional | A late top-up needs the cardholder to choose | yes |
| `card_status` | cardholder | transactional | A card is frozen, unfrozen or ended | yes |
| `card_issued` | cardholder | transactional | A new card is ready | yes |
| `card_shipping` | cardholder | transactional | A physical card ships, arrives or is activated | yes |
| `card_3ds` | cardholder | transactional | An online payment check waits in the bot | yes |
| `points_available` | cardholder | transactional | Points become usable | yes |
| `points_redeemed` | cardholder | transactional | Points are redeemed | yes |
| `points_expiry` | cardholder | transactional | Points will expire soon | yes |
| `points_hold` | cardholder | transactional | Points are put on review | yes |
| `tier_up` | cardholder | transactional | The tier goes up | yes |
| `tier_notice` | cardholder | transactional | A tier change is coming in 30 days | yes |
| `tier_down` | cardholder | transactional | The tier goes down | yes |
| `card_security` | cardholder | transactional | A security change (PIN, recovery codes, sessions, card details viewed) | yes |
| `data_check` | cardholder | transactional | Staff remind a cardholder or a business admin of details to check or fix (once a day at most) | yes |
| `concierge_closed` | cardholder | transactional | A concierge request is cancelled, declined by the business or its price runs out | yes |
| `concierge_payment_problem` | cardholder | transactional | A concierge payment arrives with an amount that does not match the quote | yes |
| `case_update` | cardholder | transactional | A case opens, gets a reply or a decision | yes |
| `dispute_update` | cardholder | transactional | A dispute changes status | yes |
| `staff_alert` | staff | staff | Something needs the team (held referral, evidence, a broadcast or social post to approve, a missed slot, a physical card to send) | yes |
| `admin_digest` | admins | staff | From 07:00 Toronto, when staff emails were held for an Admin the day before (the Admin's daily summary) | yes |
| `referral_update` | cardholder | transactional | A referral payout is held for review, approved or not paid | yes |
| `physical_order` | cardholder | transactional | A physical card is ordered | yes |
| `cards_status` | cardholder | transactional | Several cards are frozen or woken at once | yes |
| `leaderboard_prize` | cardholder | transactional | A leaderboard prize an Admin approved is paid | yes |
| `subscription_change` | cardholder | transactional | A repeat payment costs more than the last time | yes |
| `vault_free` | cardholder | transactional | A Vault number is available for the next person on the waitlist | yes |
| `wallet_ready` | cardholder | transactional | Apple Pay and Google Pay go live, for people who asked | yes |
| `licence_invoice` | business admin | transactional | A licence invoice is issued | yes |
| `invoice_sent` | a company or person we invoice | transactional | An Admin sends an invoice to anyone, or sends it again | yes |
| `licence_due` | business admin | transactional | A licence invoice is due in 3 days and still open | yes |
| `licence_overdue` | business admin | transactional | A licence invoice passes its due date unpaid | yes |
| `licence_paid` | business admin | transactional | A licence invoice is paid | yes |
| `applicant_result` | applicant | transactional | Staff invite an applicant, make an offer or decline | yes |
| `status_confirm` | visitor | transactional | Someone asks for status updates by email (they confirm the address first) | yes |
| `status_incident` | status subscriber | transactional | An incident opens, changes or is resolved, for people who asked for status updates by email | yes |
| `account_deletion_asked` | cardholder | transactional | A cardholder asks to delete the account, or staff close it: the holding period starts | yes |
| `account_deletion_cancelled` | cardholder | transactional | The deletion is stopped inside the holding period | yes |
| `account_deletion_done` | cardholder (deleted) | transactional | The personal data is erased after the holding period; the last email, then the address is removed | yes |
| `tier_receipt` | cardholder | transactional | A tier is bought from the balance | yes |
| `tier_renewal` | cardholder | transactional | A bought tier ends in 30 days, and again in 7 days | yes |
| `monthly_statement` | cardholder | transactional | On the 1st, for the month that ended, when the account had activity | yes |
| `sign_in_alert` | cardholder | transactional | A sign-in from a device or country not seen before | yes |
| `referral_paid` | cardholder | transactional | Referral earnings were paid: one notice a day with the sum | yes |
| `account_merge_ask` | cardholder | transactional | An Admin asks to join two accounts of one person: both accounts are asked to confirm | yes |
| `account_merged` | cardholder | transactional | Two accounts of one person were joined: to the address of each | yes |
| `friend_joined` | cardholder | transactional | A friend opens an account with the link (never who) | yes |
| `rewards_terms_change` | cardholder | transactional | A change to point value, expiry, fees or tiers is announced, 60 days before it starts | yes |
| `investor_sign_in` | investor | transactional | An investor asks to sign in | yes |
| `investor_invite` | investor | transactional | Staff invite an investor | yes |
| `investor_document_updated` | investor | transactional | An investor document is added or updated | yes |

## Staff alerts by role

`pb.staff_alert_event` lists every alert the team can get. `pb.staff_alert_rule` holds one row per event, role and channel (email, push, Telegram): on or off, with quiet hours. An Admin sets them at /admin/alerts, and the sender reads them each time (`app._staff_allows`). A person's own switches under Settings can only make it quieter. A to-do is always made.

A person with two roles (Support and Growth) hears what either role may hear. An alert with `pb.alert.staff_ids` is for those people only, in the list and on the phone: a lead on offer to one person, the second wave of a lead, a lead that went back or was given to somebody (`app._alert_to`, 0152). Each one opens that exact lead.

## How a cardholder hears

- Email: the outbox (Amazon SES), in one brand layout. Security, money and terms notices always go; the rest follows the cardholder's own choices.
- Portal update and push: the same news, from the same database event.
- Telegram: urgent notices only, for a linked account.
- Status incidents: the status page, its email list (double opt-in) and the Telegram channel when one is set.
- Text messages: none.
