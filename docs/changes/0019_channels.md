# 0019: cardholder updates on every channel

Migration `db/migrations/0019_channels.sql`, DB test `db/tests/19_channels.sql`. New for PiggyBank (the rule is the owner's: email by default, the urgent channel only when urgent, in-app always). PiggyBank has no phone line, so its urgent channel is a Telegram message from the bot.

| Part | What changed |
| --- | --- |
| After every cardholder email | `src/server/mail.ts` calls `app.notice_after_email` once the email is queued (never for marketing; a failure never stops the email) |
| Wording | `pb.notice_kind`: title, body and link per email code, and the Telegram text for urgent ones only (a check refuses a Telegram text on a routine one) |
| In-app | `pb.holder_notice`; `app.ch_notices` and `app.ch_notices_read` by session; the new **Updates** page in the cardholder portal with the unread count on the first page; read-only views never mark them read; purged after `notice_keep_days` (365) by a daily job |
| Push | Each update is also a push notice to the cardholder's subscribed devices (existing web push, when `push_on`), except where the flow already sends its own (support reply, quote ready, payment received) |
| Telegram | Urgent codes (concierge quote closing, security notice) are queued as an automatic bot message to the cardholder's own chat when Telegram is connected and the chat is open, at most `notify_tg_per_day` (3) a day, off with `notify_tg_urgent` |
