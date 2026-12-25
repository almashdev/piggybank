# 0003 ops_signals_leads

Release: R1.

What: Activity, to-dos, alerts, bug reports, job runs, owner steps; visitors, signals, intent score, leads, claims, the Telegram deep-link token, the unassigned-lead alert.

Ported from: Kit alerts.sql.tmpl and signals.sql.tmpl; the reference platform 0013, 0060, 0235, 0321, 0440, 0462 in shape.

Tests: db/tests/04_leads_telegram.sql

Undo: a new migration; this file is never edited once it is on main.
