# 0032: card growth and safety

Migration `db/migrations/0032_card_growth.sql`, DB test `db/tests/32_card_growth.sql`, code tests `src/features/card/address.test.ts`, `src/integrations/funding/funding.test.ts`, `src/lib/stage.test.ts`. New code (CARD_SPEC 3.1, 3.5, 3.8, 4.6): no reference platform row covers it.

| Part | What changed |
|---|---|
| Staff alert | `app._staff_alert`: a to-do, a push, a bot message to linked team members and an email (`pb.staff_mail`, `staff_mail_due`), once per key. `pb.staff.social_approver` and `compliance` flags |
| Self-referral | `pb.holder_signal` (device, wallet, payout card; hashes only), `ch_device_seen`, `holder_signal_put`, `_self_ref_match`; a trigger holds a matching referral earning, `_referral_pay` checks again before paying; release or void notifies the referrer (`referral_update`). Deposits record the sending wallet; issuer card fingerprints record the payout card |
| Evidence | `pb.dispute_evidence` (server-built key, type, size cap, hash), ops `dispute_evidence_add` and `dispute_evidence`, `ch_evidence_file`, door `card_evidence_file` (logged). Fix: the dispute notice opened `/account/disputes`, which does not exist; it now opens Help and cases |
| Leaderboard | `leaderboard_on`, `leaderboard_name` (unique, no staff-like names), `_leaderboard` (monthly, active friends, earnings as ranges), ops `leaderboard`, `leaderboard_set`, door `card_leaderboard` |
| Broadcast | `pb.broadcast`, `pb.broadcast_send`; news is opt-in (`news` topic, off until switched on); preview, wording and link checks, 3 an hour per person and a daily cap, a second Admin through `pb.card_approval`, sending at the per-minute cap in the tick; `/a_broadcast` in the bot |
| Physical cards | `card_shipment` gets country, fee, cancelled; ops `physical`, `physical_order` (sealed address, one open order, countries, first card price and replacement price, Vault number pick); door `card_shipments`, `card_shipment_address` (logged), `card_shipment_set` (engraving, shipped with tracking, delivered, cancelled with refund); `shipment_sealed` for the issuer call |
| Funding | `holder_issuer_ref` for the issuer's deposit addresses; setting `card_screening_second_layer` (on) |
