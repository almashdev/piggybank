# 0070: the account inside Telegram, the bot's profile and groups (almash REQ-079)

- `/tg` opens the account inside Telegram. The server checks Telegram's signature over the launch data; `app.tg_app_login` takes each launch once and up to one hour old. The session lasts 12 hours. Five minutes after the launch, money actions ask for the PIN (`_tg_app_stale` inside `_pin_gate`).
- Telegram on the web shows the page in a frame, where the account's cookie does not travel: it gets a one-time link to a tab of its own (`tg_app_link`). Only `web.telegram.org` may frame `/tg`; no other page may be framed.
- Admin, Telegram bot: one button writes the commands, the description, the menu button and the update address to Telegram. The minute tick does the same by itself after a deploy that changed them.
- Groups: the bot stays only where an Admin of the team with a connected Telegram account added it. Welcome, link and flood limits are off until a group admin sends /guard on; the settings are per group, in the group and in Admin. Messages in groups are never stored.
- Backward compatible: new tables, columns and functions only.
- Test: db/tests/70_bot_mini_app.sql, src/integrations/telegram/webapp.test.ts, tests/lint/bot-life.mjs. Schema marker 0070.

## For staff
- **Telegram bot** in Admin shows the groups the bot looks after and their limits.
- To add a group: connect your Telegram account, add the bot to the group yourself, and make it a group admin that may delete messages and restrict members.
