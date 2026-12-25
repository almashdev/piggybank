# 0072: the Telegram bot, faults and missing actions (REQ-079)

- Quotes: at most eight decimals for every coin, and a most for one top-up (setting `card_topup_max_usd`, 25,000).
- Buttons: `app.bot_menu` makes up to 12 one-tap buttons for one message; they end together. `bot_callback` tells a second tap from an old button and says which action ran. Cancel can take an offer back. Money still goes through `bot_prepare` (a summary, then Confirm within a minute).
- Typed answers: `bot_expect` keeps what the bot asked for 15 minutes; `bot_gate` returns it with the next update.
- Card numbers, CVV and PIN that people write are masked before anything is stored (`app._mask_cards`).
- Support: photos and files (`pb.tg_file`, kept 180 days, opened by the team through the door `inbox_file`), a receipt that names the time a person answers, team replies in the thread of the person's message, and answers to a case message go to that case.
- One top-up message goes through its three stages (`bot_track`, trigger `fund_track` on `pb.fund_deposit`). The bot no longer sends a second message about what its own answer said (`_bot_quiet` inside `_cev`; web, email and push are unchanged).
- New bot actions: concierge request, price and cancel, alert switches, quiet hours and a daily digest at the reader's own morning.
- The support case fault (the tier row read into one field) and freezing before new terms are accepted are fixed here only when 0069 or 0070 has not done it.
- Execute is granted by name: `app._grant_server()` would open functions that 0059 closed to the server.
- Backward compatible: new tables, columns and functions; the previous image runs on this schema.
- Test: db/tests/72_bot.sql, src/features/card/bot.test.ts, tests/lint/bot-life.mjs (a whole life through the webhook). Schema marker 0072.

## For staff
- Photos and PDF files people send to the bot are in the chat in the Telegram inbox: open them there.
- Your reply shows in Telegram as an answer to the person's last message.
- Card numbers people type are hidden before you see the chat. Do not ask for them.
