# 0047 what's new

Staff see a "What's new" pop-up once after a release, and a link in the staff menu opens it again (REQ-068 parity, kit 0.4.3 `whatsnew`).

- Table `pb.staff_release_seen` (person, release): RLS on, no grant for any role.
- Door entries `release_seen` (staff_read) and `release_seen_mark` (staff_do), any staff role. The server-callable list is unchanged.
- The words are in code: `src/features/whats-new/notes.ts` (checked by a unit test). Add a note when a release changes what staff do.
- Tests: `db/tests/40_parity_desks.sql`, `src/features/whats-new/notes.test.ts`.
