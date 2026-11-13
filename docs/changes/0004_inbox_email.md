# 0004 inbox_email

Release: R1.

What: Telegram chats and messages (inbound, staff replies, auto reply outside hours, send queue); email outbox, suppression, consent rules.

Ported from: New for Telegram (no CarmaCars equivalent), shaped on CarmaCars 0118; kit platform.sql.tmpl outbox; CarmaCars 0090.

Tests: db/tests/04_leads_telegram.sql, 05_email.sql

Undo: a new migration; this file is never edited once it is on main.
