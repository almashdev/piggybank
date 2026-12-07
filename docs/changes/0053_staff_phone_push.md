# 0053 Phone alerts for the team (REQ-094)

Owner: "All animations and ui and ux and functionalities and portals and everything should be in the app builds too."

- **Staff phones.** `pb.native_push` gets `staff_id` (and `cardholder_id` may be empty). `app.staff_native_push_put` and `app.staff_native_push_remove` register and retire a phone for an active staff member. One phone may hold a cardholder and a staff sign-in; each sign-out leaves the other alone.
- **What is sent.** Triggers on `pb.alert` (every tier except digest) and `pb.todo` (not manual to-dos, and not the sources that raise an alert in the same moment: inbox, chat, lead, support) queue one phone alert per phone. Admin notices (admin_only or an `/admin` address) reach Admins only. The staff's own push switch and quiet hours (0022) apply. Title only, fixed body, money amounts in the title are hidden.
- **Delivery.** The existing minute tick (`native_push_due`, `native_push_done`) sends them.
- **Server.** `POST /api/m/v1/staff/push` and `/staff/push/remove` in `src/server/mobile-staff.ts`.
- **Known edge.** Deleting a cardholder deletes a phone row that is also a staff phone; the app registers it again on the next start.
- Tests: `db/tests/43_staff_push.sql`.
