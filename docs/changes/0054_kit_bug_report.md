# 0054 Report a bug (kit)

Staff report a bug with the kit's button and dialog (REQ-055, kit 0.38.0 `bug-report`), as the platform site has it. The dialog fits a 360 px phone.

- Kit `sql/bug-report.sql.tmpl` as a migration: table `app.bug_report` (no table grant for any role), functions `app.bug_report_staff`, `bug_report_row`, `bug_reports_read`, `bug_report_create`, `bug_report_update`, server-callable.
- Changed for PiggyBank: staff are `pb.staff`; an urgent report ("Blocks my work") makes a To do with `app._todo`, closed when the report is fixed or won't fix; every report raises one Admin alert; no hub inbox functions.
- Route `/api/bug-report` (POST the report, GET one picture for its reporter or an Admin); pictures in the private file store under `bug-reports/<id>/`.
- Page `/staff/bug-reports` lists and triages the new reports; reports sent before this migration (`pb.bug_report`) stay listed below. `/staff/bug` redirects there.
- Unchanged: `pb.bug_report` and the door entries `bug_report`, `bugs`, `bugs_mine`, `bug_set_status`: the native app and self-healing still use them.
- Tests: `db/tests/44_kit_bug_report.sql`, `db/tests/02_security.sql`, the Guide me flow check, and the smoke's `portal-widgets-width` step.
