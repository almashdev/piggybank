# January 1, 2027: dates on a real iPhone, and a tab that goes to the real top (REQ-093)

Every one of the 154 Simulator pictures of January 1 was looked at. The open iPhone Duo fills its window, and typing and signing work on
the folded one. These faults were found and fixed.

- **App, dates:** an iPhone writes "Dec 31 at 00:00" where a computer writes "Dec 31, 00:00", so a task due December 30 was shown a day late
  on a phone only. The app now asks the phone for numbers and writes the words itself (`src/dates.ts`), the same as the website. Tests hold
  both against each other, play a phone that words dates in another way, and refuse a page that asks the phone for the words.
  Android 14 turns the year, month and day of Canada around, so the day is read in the one order every phone agrees on.
- **App, tabs:** pressing the open tab again stopped with half of the large title under the bar. It goes to the real top now.
- **App, number tiles:** after unfolding, tiles kept the width of the folded phone. They get a width in points now.
- **App, Website chat:** the page said "Website chat" and then "Inbox". It has one title and its own line of explanation.
- **App, sign-in:** after the open iPhone Duo was turned, the sign-in kept free room at its right for a strip that was no longer there.
- **Simulator look:** typing and the photo are done with Apple's own test tool (the kit's `sim-hand.mjs`, pinned), which has the phone's keyboard
  on the screen. The tool used before counts as a keyboard on a desk, and iOS then hides its own.

No database change.
