# 0006 careers_games

Release: R1.

What: Job postings, applications, the careers feed and sync state; the prize game (weighted draw in the database, one play per person); dashboard counts, live versions, health probe.

Ported from: the reference platform 2520 and 0950 in shape. The game and careers code is new: the reference platform versions are tied to rentals.

Tests: db/tests/07_careers_games.sql

Undo: a new migration; this file is never edited once it is on main.
