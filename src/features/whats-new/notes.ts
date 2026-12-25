import type { ReleaseNote } from '@almash/kit/src/whatsnew/notes.ts';

// What staff see once after a release (newest by date). Add a note when a release changes what staff do; the id is unique.
export const STAFF_NOTES: ReleaseNote[] = [
  { release: 'p2026-12-24', date: '2026-12-24', summary: 'One list of work, one inbox, and clear approvals.',
    items: [
      'Today is one list of everything that waits, late work first. Inbox holds Telegram, website chat, support, cases and social.',
      'Open a cardholder to find six tabs and notes only the team sees. Press / to search a person, a case, a transaction or the last four digits of a card.',
      'My passkeys: sign in with your finger, face or device PIN in place of the code.',
      'Photos and PDF files people send are in the conversation, and card numbers they type are hidden.',
      'Admins: money settings, larger refunds and larger returned balances wait for a second Admin, with old and new side by side.',
      'Admins: new pages for Bills and rates, Profit, Licensing, Transparency, Staff alerts, Telegram bot, Documents to sign and the Growth desk.',
      'The phone app does everything the account pages do: allow a declined payment once, lock a card to one shop, block a kind of shop, use and undo points, ask for and pay a concierge order, reset a PIN, delete an account.',
      'Growth: the phone app shows your own tabs, Social, Visitors and Agents.',
      'An account a person deletes closes and is erased by itself after 30 days. You get a to-do only when money or a case is in the way.'
    ] },
  { release: 'p2026-12-24-agents', date: '2026-12-24', summary: 'Every staff role gets an agent, switched off until an Admin starts it.',
    items: [
      'Agents (in the menu) shows the agent of your role. When it is on, you can ask it for something and see what came of it.',
      'The support agent answers simple questions in Telegram, the website chat and cardholder support, only from our records.',
      'Lost money, a blocked card or fraud always comes to you, as an urgent To do. An agent never answers those.',
      'A To do that starts with a number like AG-1001 is work an agent gave to a person. The Agents page says what it checked.'
    ] },
  { release: 'p2026-12-19-ports', date: '2026-12-19', summary: 'The chat answers a lost card or refund question at once.',
    items: [
      'A chat question about a lost, stolen or fraud card, or a refund, gets a fixed answer at once, and a person still replies.',
      'A form that takes an email warns when it is an Apple Hide My Email address, which may not get our messages.'
    ] },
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
