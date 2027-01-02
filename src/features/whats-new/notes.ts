import type { ReleaseNote } from '@almash/kit/src/whatsnew/notes.ts';

// What staff see once after a release (newest by date). Add a note when a release changes what staff do; the id is unique.
export const STAFF_NOTES: ReleaseNote[] = [
  { release: 'p2027-01-01-at-once', date: '2027-01-01', summary: 'Choose the files of a carousel all at once in the phone app.',
    items: [
      'In the app, Add more files on a social post now takes several at once, in the order you tap them.',
      'On a computer the staff pages fit better, and no text box makes a phone or tablet zoom in.'
    ] },
  { release: 'p2027-01-02-team-greeting', date: '2027-01-02', summary: 'The team gets a greeting on the big holidays too.',
    items: [
      'One short email on the day, to everybody in the team. An Admin can switch it off in Settings.',
      'The To do about leads that wait for their next message also comes when the agents are off.',
      'The website chat does not give the same answer twice in a row: the next step, or one of you, takes over.',
      'A PDF nobody signed reminds the person by itself after three days and again three days later. Then you get a task to call them.'
    ] },
  { release: 'p2027-01-02-one-person', date: '2027-01-02', summary: 'The inbox shows one conversation for each person, and you can search it.',
    items: [
      'Telegram, email, support, cases, website chat and contact forms of one person are one row. Buttons above the messages open each of them.',
      'Search the inbox for a name, an address or words, answered or not.',
      'Press Take it, Give it back or No answer needed under the messages. The agents and the alerts follow what you choose.',
      'The same person? suggests a cardholder when somebody typed their address. Link them only when you are sure. You can undo it.',
      'History on a cardholder or a lead has every message, email, call and update. An email from their address says that the address is not verified. All of this is in the phone app too.'
    ] },
  { release: 'p2027-01-02-team-desk', date: '2027-01-02', summary: 'New leads come to one person at a time, and each of you has your own summaries.',
    items: [
      'A new lead is on offer to one person first, then to all of Support, then to everybody. The alert opens that lead. One person gets it.',
      'A lead you claimed goes back to the team when nothing happens in time. The lead shows the time, and its history says why.',
      'A morning, an evening and a weekly summary hold what waits for you. Each line opens its item. Switch each one on or off under My notifications.',
      'One person can have Support and Growth together: both menus, both kinds of alerts, one summary.'
    ] },
  { release: 'p2027-01-02-mail-in', date: '2027-01-02', summary: 'Emails to our support address come to the inbox.',
    items: [
      'Email is a channel of the Inbox, on the website and in the phone app. Answer there: it goes out under their own email, and a reply comes back to the same conversation.',
      'An address in an email proves nothing. Say nothing about an account: ask the person to sign in and write from Support, or from the bot.',
      'Newsletters, receipts, spam and automatic answers wait under Set aside with the reason. Is one a real person? Press This is a customer.',
      'It starts when an Admin has set up receiving email. Until then the channel is empty.'
    ] },
  { release: 'p2027-01-02-bills', date: '2027-01-02', summary: 'Bills that repeat, invoices to anyone, and partner payouts in one list.',
    items: [
      'Admins: a bill that repeats is entered once under Books and approved once by another Admin. It then comes into the books on its day, with a To do to pay it.',
      'Write an invoice to any person or company under Books. They get an email with the PDF and a private page that says how to pay. It needs the company name, address and tax number in Settings first.',
      'Referrals has one list of what is owed to partners. Check it, have a large one approved by a second Admin, pay it yourself, then enter the reference. Each partner gets a statement.',
      'A payment written down wrong can be corrected with a reason. The first entry stays in the history.'
    ] },
  { release: 'p2027-01-02-calls', date: '2027-01-02', summary: 'Businesses can book a call, and you can speak instead of typing on the website.',
    items: [
      'A business books a call about the licence on the licensing page. The lead shows it, Calls in Leads lists them, and you can move or cancel one. It starts when an Admin enters the hours and the link in Settings, Licensing.',
      'Press in a long box and choose Speak instead of typing. Your words appear in the box: read them before you send.',
      'Admins: each night the site opens its own public pages. Health shows what it found, and each new problem is one To do that closes by itself when it is fixed.'
    ] },
  { release: 'p2027-01-02-sign-docs', date: '2027-01-02', summary: 'Send any PDF to be filled in and signed.',
    items: [
      'PDFs to sign, in the menu: choose a PDF, and the places for a name, a date and a signature are found for you. Move them, or add your own.',
      'Up to ten people sign, by typing or drawing. Each one gets a private link by email.',
      'When the last one has signed, everybody gets the signed PDF with its certificate. It works on the website and in the phone app.'
    ] },
  { release: 'p2027-01-02-greeting-places', date: '2027-01-02', summary: 'Holiday greetings give points only in the countries an Admin allows.',
    items: [
      'Campaigns, Holiday greetings shows who would get points today and who gets words only, before you switch it on.',
      'Points go only to people we know are in a country on the list. It starts with Canada. Everybody else gets an email that does not name points.',
      'Admins change the list there. The growth desk reads the same numbers, on the website and in the phone app.'
    ] },
  { release: 'p2027-01-02-watch', date: '2027-01-02', summary: 'Less noise, and the calendar is filled in for you.',
    items: [
      'A message that only says ok or thank you makes no to-do and no alert any more.',
      'Interviews and townhalls have Add to calendar. An applicant gets the calendar entry by email, and a reminder the day before.',
      'A lead from Telegram told you their email address? Add it on the lead and write to them from there.',
      'A message you ask an agent to send to a lead goes out, once for each request.',
      'The team hears when many visitors are on the site at once or a day brings many requests. Nobody gets two marketing emails within two days.'
    ] },
  { release: 'p2027-01-01-emails-leads', date: '2027-01-01', summary: 'Nobody is left halfway, and a quiet lead gets one good message.',
    items: [
      'Leads has a new tab, Gone quiet: press Follow up, or tick several, and each gets one short message. A form left unsent gets its link.',
      'Two leads of one person can be joined with one button on the lead.',
      'A lead without an owner is brought up again up to three times, by day.',
      'A visitor in the chat can leave an email or a Telegram name. An answer they did not see goes to the email by itself.',
      'New cardholders get a welcome, and one reminder when a card or top-up is not finished.'
    ] },
  { release: 'p2026-12-26-app-rest', date: '2026-12-26', summary: 'The last things only the website could do are in the phone app.',
    items: [
      'Press the three dots on Leads or To do, then Select several, and do one thing to all of them.',
      'Approve several social posts at once after you read each text, and add more files to a post.',
      'Admins: see where leads come from, and open an account as the person sees it, read only.',
      'The More tab no longer keeps a page of the team when you change to My card.'
    ] },
  { release: 'p2026-12-26-same', date: '2026-12-26', summary: 'The phone app and the website now show and do the same.',
    items: [
      'Today in the app is the real work list, and its Inbox holds every channel with Send and next.',
      'Your to-dos and their number are your own: what only an Admin can do is no longer on the list of Support.',
      'Times on the website are Toronto time, as in the app.',
      'Admins: books, profit, licensing, documents to sign, saved replies and the bot settings are in the app too.'
    ] },
  { release: 'p2026-12-26-agents-answer', date: '2026-12-26', summary: 'Everybody who writes gets a word at once, also when a person must answer.',
    items: [
      'When an agent gives a conversation to you, the person has already heard that we have the message and that a person replies.',
      'Write your decision in Agents and the agent tells them in its own words. Or answer yourself: that closes the To do.',
      'An agent that says a person will reply always leaves a To do for that person.'
    ] },
  { release: 'p2026-12-26-photos', date: '2026-12-26', summary: 'The app shows the photos and PDFs people send you.',
    items: [
      'Open a cardholder or a Telegram chat in the app: a photo or PDF has its own button in the message, as on the website.',
      'Growth: Social in the app has one row of pages, and the status is one button that opens the list.'
    ] },
  { release: 'p2026-12-26-waiting', date: '2026-12-26', summary: 'Nobody waits without limit, and a person can be left to people.',
    items: [
      'A message that waits an hour is an urgent alert. Press Done on its to-do when no answer is needed.',
      'A lead or a cardholder has the button Only a person writes: agents, automatic answers, news and reminders then leave them alone.',
      'The line beside the reply box says where your answer goes. A person whom no email reaches now gets it by Telegram.',
      'Admins: Health shows when each job last had work, and a job whose sends all fail now says so.'
    ] },
  { release: 'p2026-12-26-find-choice', date: '2026-12-26', summary: 'Type to find a choice in every long drop-down list.',
    items: [
      'Open a list with more than a few choices and type part of the name. It works on the website and in the app, on a phone and on a computer.'
    ] },
  { release: 'p2026-12-26-follow-up', date: '2026-12-26', summary: 'A form left unfinished is a lead, and you can undo what an agent changed.',
    items: [
      'Support and Growth: a form a visitor started and did not send is now a lead, and its page says so. Reach out once and offer to finish it with them.',
      'Admins: Agents lists what each agent changed, with Undo.'
    ] },
  { release: 'p2026-12-26-lists', date: '2026-12-26', summary: 'Find, filter and sort every list, and late cases on Today.',
    items: [
      'A list with 8 rows or more has a box to find a row, filters such as Status, and the order. The site remembers your order on every device.',
      'Today says how many cases are late. Press it for the list, which is also the new tab Late in Cases.',
      'Pages are calmer: one short line at the top, and the rules of the page under Good to know.'
    ] },
  { release: 'p2026-12-26-voice', date: '2026-12-26', summary: 'Speak instead of typing in the phone app.',
    items: [
      'Phone app, after the next app update: Speak instead of typing stands under every long box, and Fill by voice on a form with four fields or more. Read the words before you save.',
      'The buttons show once the speech key is on the server. Secrets, codes and wallet addresses are always typed.',
      'Anybody can read the public pages they opened in the last seven days when there is no signal.'
    ] },
  { release: 'p2026-12-26-greetings', date: '2026-12-26', summary: 'A short greeting by email on every holiday.',
    items: [
      'Admins: Campaigns has Holiday greetings. It is off until you switch it on, and it needs the postal address in Settings.',
      'Cardholders who agreed to news get one email on the day, and people who use their card get a few points with it.',
      'You can change the words or the day of each holiday. The growth desk shows the same list.'
    ] },
  { release: 'p2026-12-25-bar', date: '2026-12-25', summary: 'A faster live map, pictures in bug reports and a clearer bar in the phone app.',
    items: [
      'Visitors: a new visitor shows on the map within a few seconds, on the website and in the phone app.',
      'Report a bug takes up to 6 pictures at once, on the website and in the phone app. They are sent while you carry on.',
      'Phone app, after the next app update: every page has one bar at the top with its search, your alerts with their number, and the rest behind the three dots.',
      'Phone app: open a report in Bug reports to see its pictures. Admins set its status there.'
    ] },
  { release: 'p2026-12-25-todos', date: '2026-12-25', summary: 'To dos close by themselves, and a bug that comes back opens again.',
    items: [
      'The same fault makes one To do, not one for each person who meets it. It opens again if the fault comes back after the fix.',
      'You get an email when somebody decides on the approval you asked for.',
      'The To do about the monthly budget of the agents closes when the new month starts.'
    ] },
  { release: 'p2026-12-25-uploads', date: '2026-12-25', summary: 'Choose several files at once and carry on while they are sent.',
    items: [
      'Social: the file of a post is sent while you carry on. Add more files takes the rest of a carousel at once, in the order they show.',
      'Cardholders can choose several photos at once for a dispute or for the team. You get one message with all of them, and one notice for the files of a dispute.',
      'Files on their way show at the bottom of the screen. A file that did not go says why, with Retry and Remove.'
    ] },
  { release: 'p2026-12-25-map', date: '2026-12-25', summary: 'Visitors is a live map, and alerts clear once opened.',
    items: [
      'Visitors opens on a map of the world: who is on the site now, today and in the last 7 days, with the new leads.',
      'Tap a dot, or a line beside the map, for the place, the page and where the person came from. A lead opens from there.',
      'Someone who closes the site leaves the map within 2 minutes. Live now and Today count the same way.',
      'An alert goes away once you open it or its page, on every device. A conversation one of the team opened no longer counts for the others.',
      'Push notices come back by themselves when your browser drops them.'
    ] },
  { release: 'p2026-12-25-widget', date: '2026-12-25', summary: 'Choose what the widget on your iPhone shows.',
    items: [
      'On an iPhone, hold the widget and press Edit Widget to put your to-dos or the new leads first. Admins can put approvals first, and a label in the corner counts them.',
      'Cardholders can choose too: top-ups, new cards, cases or the concierge. A label in the corner counts what waits for them elsewhere.'
    ] },
  { release: 'p2026-12-25-phone', date: '2026-12-25', summary: 'The phone app now shows your open work on the Home Screen.',
    items: [
      'Add the PiggyBank widget to your phone: people who wait, your to-dos and new leads. Admins see approvals, Growth sees posts that need work.',
      'Hold the app icon for a short menu of the pages you use most.',
      'A tap on an alert opens its page, also when the app was closed or locked.',
      'Cardholders on an iPhone can follow a top-up on the Lock Screen, from the first confirmation until it is on the card. No amount is shown there.'
    ] },
  { release: 'p2026-12-25', date: '2026-12-25', summary: 'New guides and short lessons, and four things you may have missed.',
    items: [
      'Admins: Leads has a Dashboard. It shows where people come from, the accounts they made and the cards they got.',
      'Alerts about the same person stand on one card: a visit, a chat and a form are no longer three.',
      'Social has a Monthly plan. Next month is written ahead on the 20th, and you read, change and approve it there.',
      'The welcome prize game is now a cookie jar: people guess the cookies, then see their prize. The prizes and chances are the same.',
      'The guide has new chapters on data checks, licensing, visitors and Guide me. Growth has a guide of its own.',
      'The academy has short new lessons with something to try. A section you passed stays passed.',
      'Admins: a leaderboard prize above the limit waits for a second Admin, in Approvals on the website and in the app.',
      'You get an alert when someone keeps trying a wrong password on your account.',
      'Admins: SEO and facts lists the facts still missing, and there are five new public pages about the card and licensing.'
    ] },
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

// Where the guides explain each release (portal#chapter, docs/guides/src). guides.test.ts fails for a release without one.
export const NOTE_GUIDES: Record<string, string[]> = {
  'p2027-01-01-at-once': ['staff#social', 'admin#social', 'growth#social'],
  'p2027-01-02-team-desk': ['staff#leads', 'staff#notifications', 'admin#team'],
  'p2027-01-02-one-person': ['staff#inbox', 'staff#cardholders'],
  'p2027-01-02-bills': ['admin#books', 'admin#campaigns'],
  'p2027-01-02-calls': ['staff#leads', 'staff#alerts', 'admin#licensing', 'admin#health', 'cardholder#app'],
  'p2027-01-02-mail-in': ['staff#inbox'],
  'p2027-01-02-sign-docs': ['staff#documents', 'growth#documents', 'admin#documents'],
  'p2027-01-02-watch': ['staff#inbox', 'staff#leads', 'staff#agents', 'staff#alerts', 'staff#townhall', 'admin#interviews', 'admin#campaigns', 'admin#self-healing'],
  'p2027-01-01-emails-leads': ['staff#leads', 'staff#inbox', 'admin#settings', 'cardholder#concierge', 'cardholder#business'],
  'p2026-12-26-app-rest': ['staff#getting-started', 'staff#leads', 'staff#account-view', 'staff#social', 'admin#social', 'admin#lead-dashboard'],
  'p2026-12-26-same': ['staff#getting-started', 'staff#inbox', 'admin#getting-started', 'growth#getting-started'],
  'p2026-12-26-agents-answer': ['staff#agents', 'admin#agents'],
  'p2026-12-26-photos': ['staff#inbox', 'staff#cardholders', 'growth#social'],
  'p2026-12-26-waiting': ['staff#inbox', 'staff#leads', 'staff#cardholders', 'admin#health'],
  'p2026-12-26-find-choice': ['staff#lists', 'admin#lists', 'growth#lists'],
  'p2026-12-26-follow-up': ['admin#agents', 'staff#leads'],
  'p2026-12-26-lists': ['staff#lists', 'admin#lists', 'growth#lists', 'staff#cases'],
  'p2026-12-26-voice': ['staff#alerts', 'cardholder#app'],
  'p2027-01-02-team-greeting': ['admin#campaigns'],
  'p2027-01-02-greeting-places': ['admin#campaigns', 'growth#campaigns'],
  'p2026-12-26-greetings': ['admin#campaigns', 'growth#campaigns'],
  'p2026-12-25-bar': ['staff#visitors', 'staff#alerts', 'growth#visitors', 'admin#health'],
  'p2026-12-25-todos': ['staff#getting-started', 'staff#alerts'],
  'p2026-12-25-uploads': ['staff#social', 'growth#social', 'cardholder#evidence', 'cardholder#support'],
  'p2026-12-25-map': ['staff#visitors', 'staff#alerts', 'growth#visitors'],
  'p2026-12-25-widget': ['staff#alerts', 'cardholder#app'],
  'p2026-12-25-phone': ['staff#alerts', 'growth#week', 'cardholder#app'],
  'p2026-12-25': ['admin#lead-dashboard', 'staff#alerts', 'staff#social', 'admin#game', 'staff#data-checks', 'admin#licensing', 'staff#visitors', 'staff#guide-me', 'growth#week', 'admin#cards-growth', 'staff#passkeys', 'admin#seo'],
  'p2026-12-24': ['staff#inbox', 'staff#cardholders', 'staff#passkeys', 'admin#settings', 'admin#books', 'cardholder#delete'],
  'p2026-12-24-agents': ['staff#agents', 'admin#agents'],
  'p2026-12-19-ports': ['cardholder#lost', 'cardholder#getting-started'],
  'p2026-12-19': ['staff#alerts'],
  'p2026-12-05': ['staff#search', 'staff#live-now', 'admin#getting-started']
};
