# 0023: staff agreement, hub summary, phone tokens

Migration `db/migrations/0023_agreement_hub.sql`, DB test `db/tests/22_notify_agreement.sql`.

| Part | What changed |
| --- | --- |
| Staff agreement | `pb.staff.engagement`, `pb.staff_agreement` (one signature per staff member per version); the academy pages redirect to `/staff/agreement` until signed; Admin sees who signed |
| Hub card | `app.hub_summary()`: counts and totals only, no personal data; served by `/internal/v1/summary` behind a bearer key (SHA-256 compared in constant time) |
| Phone tokens | `pb.native_push`, `app.ch_native_push_put/remove`, used by the mobile API (`/api/m/v1`) |
