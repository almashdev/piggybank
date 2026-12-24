# 0045: Unanswered, Live now, Reports and KPIs (REQ-068 parity)

Migration `db/migrations/0045_parity_desks.sql`, DB test `db/tests/40_parity_desks.sql`.

- Every staff member sees what waits for a person, longest wait first (`/staff/unanswered`), and who is on the site now (`/staff/live-now`).
- Admins also see 30 days of reports and the KPIs (`/admin/reports`, `/admin/kpis`).
- Read-only functions behind the staff door; no new table. Record written December 24, 2026.
