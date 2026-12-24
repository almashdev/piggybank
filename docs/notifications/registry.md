# PiggyBank: notification registry (generated Dec 5 2026)

Source: this repo's email catalogue plus the kit investor emails. Reference: the reference platform alert matrix. Email goes through the notification outbox (Amazon SES).

- Portals: public site, cardholder account, partners, staff, admin, investor, Telegram bot
- Push: web push (src/app/api/push/subscribe) and FCM
- SMS: none
- In-app: staff notifications page; no rule table

## Emails

| Code | Goes to | Category | Moment | Wired in code |
| --- | --- | --- | --- | --- |
| `lead_welcome` | visitor | transactional | A visitor leaves an email on a form instead of opening the bot | yes |
| `game_prize` | visitor | transactional | A visitor wins a prize in the game | yes |
| `job_application_received` | applicant | transactional | Someone applies on the careers page | yes |
| `interview_invite` | applicant | transactional | An Admin plans or moves an interview | yes |
| `interview_cancelled` | applicant | transactional | An Admin cancels a planned interview | yes |
| `sign_request` | signer | transactional | An Admin sends a document to sign | yes |
| `cardholder_magic_link` | cardholder | transactional | A cardholder asks to sign in | yes |
| `cardholder_support_reply` | cardholder | transactional | Staff reply to a cardholder's support message | yes |
| `cardholder_security_notice` | cardholder | transactional | A password is set, changed or removed, or a change of email is asked for or done | yes |
| `cardholder_email_change` | cardholder (new address) | transactional | A cardholder asks to change their email | yes |
| `cardholder_email_hold` | cardholder (old address) | transactional | A new email address was confirmed and the change waits: the old address can stop it | yes |
| `cardholder_pin_reset` | cardholder (signed in) | transactional | A signed-in cardholder asks to reset a forgotten PIN | yes |
| `concierge_payment_extra` | cardholder | transactional | A payment arrives for a concierge order that is closed or already paid | yes |
| `concierge_quote_reminder` | cardholder | transactional | A quote is about to run out and no payment was seen | yes |
| `business_request_waiting` | business admin | transactional | A concierge request has waited for a price | yes |
| `review_request` | cardholder | transactional | Some days after a concierge order is paid, once, when it has no review | yes |
| `licence_invoice` | business admin | transactional | A licence invoice of the month is made | yes |
| `licence_paid` | business admin | transactional | A licence payment is confirmed | yes |
| `campaign_test` | staff | staff | A person sends a campaign to themselves as a test | yes |
| `marketing_campaign` | people who agreed to news | marketing | An Admin sends a campaign | yes |
| `concierge_quote` | cardholder | transactional | A business answers a concierge request with a price | yes |
| `concierge_paid` | cardholder | transactional | A concierge payment reaches the set confirmations | yes |
| `staff_invite` | staff | staff | The super admin invites a team member | yes |
| `staff_daily_digest` | staff | staff | Once a day when something is open | yes |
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
| `tier_renewal` | cardholder | transactional | A paid tier year ends in 30 or 7 days | yes |
| `referral_joined` | cardholder | transactional | A friend joins with the referral code | yes |
| `referral_paid` | cardholder | transactional | Referral earnings of the day before were paid | yes |
| `subscription_change` | cardholder | transactional | A repeat payment costs more than the last time | yes |
| `vault_free` | cardholder | transactional | A Vault number is free for the next person on the waitlist | yes |
| `wallet_ready` | cardholder | transactional | Apple Pay and Google Pay go live, for people who asked | yes |
| `investor_sign_in` | investor | account | An investor asks to sign in | yes (kit investor/email.ts) |
| `investor_invite` | investor | account | Staff invite an investor | yes (kit investor/email.ts) |
| `investor_document_updated` | investor | transactional | An investor document is updated | yes (kit investor/email.ts) |

## Gaps

- Done (0051): concierge cancellation (`concierge_closed`) and payment problem (`concierge_payment_problem`). Card declines already had `card_declined`.
- Candidate: staff alerts by role (only 1 waiting/escalation code)
- Done (kit 0.42 and later): every email, marketing included, goes through Amazon SES.
- Not for this brand: text messages. PiggyBank has no phone line; Telegram is the urgent channel.
- Open: a table of staff alert rules (who, how urgent, on or off) by role; staff mail goes to the whole team list.
- Verified: Investor portal emails (sign_in, invite, document_updated, kit investor/email.ts) are sent by the kit and are not in `emails/catalogue.json`; they are listed above.
- Done (0056): data check reminders (`data_check`); db/tests/46_notification_matrix.sql fails when a catalogued email has no recipient or channel, or a notice the database sends has no notice kind or email.
- Done Dec 20: CI runs check-notification-registry (REQ-030, kit 0.42.0): an email in the catalogue with no row here fails the build.
