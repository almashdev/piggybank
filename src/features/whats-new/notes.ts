import type { ReleaseNote } from '@almash/kit/src/whatsnew/notes.ts';

// What staff see once after a release (newest by date). Add a note when a release changes what staff do; the id is unique.
export const STAFF_NOTES: ReleaseNote[] = [
  { release: 'p2026-12-19', date: '2026-12-19', summary: 'Report a bug is a button in the menu, and the pages fit a phone.',
    items: [
      'Report a bug takes a picture of the page, then asks what happened and how bad it is.',
      'Bug reports lists what you sent, with the status an admin set.',
      'What\'s new and Report a bug fit a 360 px phone screen.',
    ] },
  { release: 'p2026-12-05', date: '2026-12-05', summary: 'The staff portal has new desks and a faster way around.',
    items: [
      'Press / or Ctrl+K to search any page.',
      'Unanswered and Live now show who is waiting and who is on the site right now.',
      'Reports and KPIs (Admin) show the last 30 days and the key counts.',
      'My bug reports lists what you sent and whether it is fixed.',
    ] },
];
