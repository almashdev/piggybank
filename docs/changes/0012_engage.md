# 0012 engage

Release: R3 (the rows left over).

What: the usage guard (a daily ledger per meter with a ceiling, an alert at 80 percent and at the ceiling), website live chat (one thread per browser, staff replies, optional AI replies that hand over to a person, auto close), email campaigns (only to people who agreed, each address once, within the day's ceiling), site search (query log by words only) and the staff search, and web push (subscriptions only on real push services; a push carries no text, the service worker pulls it).

Ported from: the reference platform 0080, 0221, 0323, 0060, 0370, 0371, 0510, 2520, 0561, 0200, 0300, 0463 and `f/chat/guardrails.ts`, `i/llm`, `f/search/index-items.ts` in shape. Push without a payload is new.

Changed in place (with patch_fn): `app._cardholder_reply`, `app.biz_quote`, `app.pay_seen`, `app.ch_support_send` (push notices), `app.job_purge`.

Settings: usage_ai_daily_max, usage_chat_daily_max, usage_campaign_daily_max, usage_push_daily_max, usage_email_daily_max, push_on (off), chat_on (on), chat_greeting, chat_ai_on (off), chat_ai_mode (fake), chat_handoff_text, chat_idle_close_minutes.

Tests: db/tests/12_engage.sql, unit tests in src/features/chat, src/features/search, src/integrations/push, sections 4f and 5 of tests/lint/smoke.mjs.

Undo: a new migration; this file is never edited once it is on main.
