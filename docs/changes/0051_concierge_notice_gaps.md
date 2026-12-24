# 0051: two missing concierge notices (REQ-021)

Migration `db/migrations/0051_concierge_notice_gaps.sql`, DB tests `db/tests/09_concierge.sql` and `46_notification_matrix.sql`.

- A cardholder is told when a request closes without a payment (`concierge_closed`) and when a payment arrives that does not match the quote (`concierge_payment_problem`): updates page, push and email.
- Record written December 24, 2026.
