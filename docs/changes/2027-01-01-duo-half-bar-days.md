# January 1, 2027: the right half of an open iPhone Duo, whole titles, and the day in Toronto (REQ-093)

Every one of the 607 Simulator pictures of December 26 was looked at. No page failed to open. These faults were found and fixed.

- **App, open iPhone Duo:** the page in the right half was 84 points too narrow: the strip the phone keeps free was taken off twice. That
  put one tile in a row, cut titles and broke "Confirming" in the middle. The right half now has a width of its own (`side` in `frame.ts`),
  and a test adds the parts up to the window at every width.
- **App, bar:** five round buttons left no room for the title on a phone and in half a window ("Fees and lim...", and Today had none). At
  most three stand there now, the rest is in the menu (`mapFor`). A test checks every tab and page and that no button is lost. With unread alerts the bell stays in sight on every team tab.
- **App, steps of a top-up:** a step's name gets smaller before it would break inside a word.
- **App, signature:** VoiceOver says that the signature is drawn.
- **App, typing:** kit 0.116.3 brings the line being typed back into view when it stood behind the bar. On Android the bar's buttons reach the
  page's edge (`clear`).
- **Website and app, days:** a day was cut out of a moment's text in nine places, which is tomorrow after 7 p.m. in Toronto (closed months,
  passkeys, guides, the month to publish, the date picker, post figures, the sitemap, the months of a statement, the day of a review). A test refuses it from now on.
- **Website and app, Today:** a task due December 24 said "due Dec 25, 00:00". It says "due Dec 24".
- **Simulator look:** the folded iPhone Duo is held upright, and typing and signing in are done on the open one too: both were filmed in the wrong
  shape. It presses the phone's own keys, goes back when it passed a field, and no longer calls the heading "Something went wrong?" an error.

No database change.
