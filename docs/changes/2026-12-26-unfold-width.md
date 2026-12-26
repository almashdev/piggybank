# December 26, 2026: the second half keeps its width on an opened iPhone Duo (REQ-084)

- **App:** the page beside a list has a width of its own. It took what was left over (`flex: 1`), and on iOS a part that starts to do so
  when the phone is opened can keep its folded width. Folded, opened and folded again looks right in the web render at the Duo's sizes.
- **Keyboard:** kit 0.99.13 brings the whole box a person types in above the iPhone's keyboard, not only its first line.
- **Simulator look:** three more pictures a run: the last page folded again, and a long box low on a page, before and after typing. The run
  fails when the box's lower edge is under the keyboard.

No database change.
