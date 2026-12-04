# 0030: the Telegram bot

Migration `db/migrations/0030_card_bot.sql`, DB test `db/tests/26_card.sql`, code test `src/features/card/bot.test.ts`. New code (CARD_SPEC 4).

| Part | What changed |
|---|---|
| Gate | `bot_gate`: each update id once (24 h), 30 updates a minute per person |
| Sign-up | `bot_start` keyed to the Telegram user id, referral only for a new account, not self, not a loop, bursts reviewed |
| Sign-in | The login message now has Approve and Deny buttons and shows the page's code to compare; `bot_web_link` and `ch_tg_web_login` (one-time, 10 minutes); recovery-code sign-in with a 48-hour money hold |
| Buttons | `bot_buttons` for one-tap actions (never money); money uses `bot_prepare` (summary, 60-second confirm) |
| Team | `bot_admin` for linked team members with two-step sign-in: /a_user, /a_tx, /a_freeze (confirm), /a_stats, /a_incident, /a_case |
