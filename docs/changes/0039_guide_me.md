# 0039 Guide me

- What: the kit's `sql/guide-me.sql.tmpl` as it is (staff table `pb.staff`, active `status = 'active'`, Admin `role in ('admin', 'super_admin')`), with no table grant to the server role; cardholders are person kind `holder`. The three Guide me functions join the pinned server-callable list in `db/tests/02_security.sql`. The kit's `guide-me/` module is vendored (`packages/kit/VENDORED_FROM`).
- Screens: Guide me in the staff side menu (every role) and on the cardholder home; `/api/guide-me` (staff with the second step, or `?as=holder`, never while staff view as a cardholder), as the platform site has it.
- Step files: `src/features/guide-me/flows/*.json`, checked by `src/features/guide-me/flows.test.ts` (kit `checkFlows`); coverage in `docs/guide-me-coverage.md`.
- Tests: `db/tests/38_guide_me.sql` (the kit's test, browser roles checked by their grants).
