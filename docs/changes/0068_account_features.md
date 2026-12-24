# 0068: the cardholder account, new parts (REQ-078)

- New holder operations: `card_activate`, `allow_once`, `will_it_work`, `card_lock`, `card_category`, `subscriptions`, `sub_allow`, `thread`, `support_send`, `support_photo`, `recovery_open`, `vault_pref`, `vault_wait`, `tier_renew`, `wallet_notify`, `concierge_request`.
- Authorization check: an allowed payment passes once (same shop, same amount, `card_allow_once_min` minutes), locked cards take one shop until their end date, kinds of shop can be blocked by name, allowed subscriptions pass in a pause. A card that pays such a subscription stays awake at the issuer, so this needs an issuer that asks us before each payment.
- New issuer command `activate` for physical cards (adapter method `activateCard`).
- New tables: `card_pass`, `sub_allow`, `vault_waitlist`, `support_photo`.
- Every account has a referral code. Notices: a friend joined, yesterday's earnings, a subscription costs more, a paid year ends (30 and 7 days before), a Vault number is free, phone wallets are live (setting `card_wallets_on`).
- Spending by any month with the month before and twelve months; statements for a month or a year.
- Backward compatible: the previous image runs on this schema.
- Test: db/tests/68_account_features.sql. Schema marker 0068.

## For staff
- Photos cardholders send to support show in the cardholder's messages.
- Concierge requests can carry a kind, dates and a budget.
