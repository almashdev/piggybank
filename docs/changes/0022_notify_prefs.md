# 0022: notification preferences and comms fallbacks

Migration `db/migrations/0022_notify_prefs.sql`, DB test `db/tests/22_notify_agreement.sql`.

| Part | What changed |
| --- | --- |
| Cardholders | `pb.notify_pref` (topic by email, push, Telegram), `pb.notify_setting` (instant, daily, weekly; quiet hours in a time zone). Locked kinds (`pb.notice_kind.locked`: security notices, quotes, payment received) ignore all of it. `app.notice_route` decides send, skip or hold for each cardholder email |
| Digest | Held updates stay in the portal; `app.notify_digest_due` returns who is due and the `digests` job sends one `cardholder_digest` email |
| Staff | `pb.staff_notify` (push on or off, daily email on or off, quiet hours) through the door; staff push respects it |
| Fallbacks | Stale Telegram notices are dropped after 6 hours; a failed Telegram notice raises a to-do; the last push device dropped leaves an "alerts stopped" update |
