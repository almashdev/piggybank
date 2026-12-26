# 0118: what the first good iPhone film showed (REQ-084)

- A security notice has the title "Security notice". Before, its first sentence stood there twice, and a phone cut the title in the middle of a word.
- The first text of a list in the iPhone app is no longer cut at its bottom. The room for a title that the iPhone draws itself was taken off that text.
- Short names in the bar at the top: Inbox, and Tax and codes.
- The Simulator walk sends a photo through the support form and asks the site whether it kept it, presses the lowest field and the chat and looks that they stand above the keyboard, and opens pages again with the site gone.

Migration: 0118_security_notice_title.sql. Backward compatible.
Test: db/tests/26_card.sql, src/sim.test.ts, workflow `apps-native-look`.

## For cardholders
- Security notices have a short title.
