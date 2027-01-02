# Who may do what: roles, pages and door checks

The database decides. `app.door` reads the person's roles from `pb.staff` on every call, so a change counts on the next click; the pages and the menus only follow (`src/features/portal/menu.ts`, `src/features/growth/role.ts`, and in the app `growthRole.ts` and `session.ts`).

## The roles of the team

| Role | What it is for | May also hold |
|---|---|---|
| Super admin | Everything, and the team itself | nothing: it has all of it |
| Admin | Everything but the team | nothing: it has the work of Support and Growth |
| Support | People: inbox, leads, cardholders, cases, disputes, shipments | Growth |
| Growth | Links, campaigns, profiles, posts, visitors. Never a cardholder | Support |

`pb.staff.role` is the first role and `extra_roles` holds the second one. A table check allows one mix only: Support with Growth. Such a person has `role = 'support'` and `extra_roles = {growth}`, so the release before 0151 still runs and sees Support. Business admins, referral partners, investors and cardholders are not staff: they have sign-ins of their own.

## The door

| Call | Growth | Support | Support and Growth | Admin | Super admin |
|---|---|---|---|---|---|
| `staff_read`, `staff_do` | only the names in `app.role_door` | yes, without the growth desk | yes, with the growth desk | yes | yes |
| `admin_read`, `admin_do` | no | no | no | yes | yes |
| `super_read`, `super_do` | no | no | no | no | yes |

Every call needs a live session and the second sign-in step. The growth desk calls check `app._growth_need()` themselves.

## The pages

| Pages | Growth | Support | Support and Growth | Admin | Super admin |
|---|---|---|---|---|---|
| Today, To do, Inbox, Leads, Cardholders, Cases, Disputes, Reviews, Physical cards, Activity, Live now, Data checks, Search | no | yes | yes | yes | yes |
| Growth desk (`/staff/growth`) | yes | no | yes | yes | yes |
| Social | yes | read, and write with the social switch | yes | yes | yes |
| Visitors, PDFs to sign, Townhall, My notifications, My passkeys, Guide, Academy, Bug reports | yes | yes | yes | yes | yes |
| Agents | the Growth agent | the Support agent | both | all, with the switches | all, with the switches |
| Every page under `/admin` but Team | no | no | no | yes | yes |
| Team (`/admin/staff`) | no | no | no | no | yes |

Alerts, summaries, the Guide, the Academy and the documents to sign follow the same rule: a person with two roles gets what either role gets, each thing once.

## Who changes a role

- Only a super admin, under **Team**, on the website or in the app. Nobody changes their own role, and nobody is made super admin from a screen.
- A super admin's role cannot be changed there. The last active super admin cannot be removed, suspended or lowered by any path: a trigger on `pb.staff` refuses it, also for two at the same moment. An agent's account does not count.
- A change signs the person out everywhere and is written in the audit log with who did it.
- Money stays under the rules of the second Admin, whatever roles a person has.

Tests: `db/tests/99_zzzzzzzzzzd_team_desk.sql`, `db/tests/69_access.sql`, `src/features/portal/menu.test.ts`, `apps/piggybank-native/src/staff.test.ts`.
