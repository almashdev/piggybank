import type { Deck } from '@almash/kit/src/learn/index.ts';

// The investor deck's slides (kit learn: DeckView for an Admin, PitchDeck in features/investor for an investor). An investor
// reads every word of it, sources included: plain language, no file names, no builder notes (investor-library.test.ts).
// A figure the owner or the issuer has not confirmed says "to confirm". PiggyBank stands on its own: no other brand appears.
export const deck: Deck = {
  business: 'PiggyBank',
  title: 'PiggyBank: investor deck',
  asOf: '2026-12-25',
  slides: [
    { kind: 'title', title: 'PiggyBank', subtitle: 'A crypto card you order, top up and control in Telegram, on the web and on your phone, with one fee on top-ups, points and a concierge service.' },
    { kind: 'points', title: 'The problem', points: [
      'People who hold crypto want to spend it at ordinary shops without hidden costs.',
      'The loudest complaint about crypto cards is frozen money and silent support.',
      'Businesses that want to offer a card or discounts to their own customers have no ready, branded way to do it.'
    ] },
    { kind: 'points', title: 'Our answer', points: [
      'A card that starts in a Telegram chat. The account is made there in one tap.',
      'One fee on spending money: 4 percent of a top-up, shown before every payment.',
      'A card people control themselves: freeze, limits, single-use cards, disputes and statements.',
      'A written promise when we restrict an account: a case the person can see, a reply in 24 hours and a decision in 5 business days.',
      'A concierge that sells discounted services to cardholders, also licensed to other businesses under their own brand.'
    ] },
    { kind: 'points', title: 'The card platform', points: [
      'Our own money ledger: every movement has two sides that must agree.',
      'Crypto top-ups with the rate locked for 15 minutes. Every deposit is credited or looked at by a person.',
      'Points on what people spend, three tiers, and a numbered metal card at the top.',
      'Free disputes, with the state shown step by step.',
      'The full card number, security code and PIN stay with the card issuer. We never store them.'
    ] },
    { kind: 'figures', title: 'The card in numbers', figures: [
      { label: 'Fee on a top-up, the only fee on spending money', value: '4%', source: 'our price list' },
      { label: 'Tiers', value: '3', source: 'our price list' },
      { label: 'Points per dollar, by tier', value: '1, 2 or 4', source: 'our rewards terms' },
      { label: 'Numbered metal Vault cards', value: '100', source: 'our price list' }
    ], note: 'An Admin can change these. A change that is worse for cardholders is announced 60 days ahead.' },
    { kind: 'points', title: 'One account, three places', points: [
      'Telegram: order, top up, freeze and ask for help in the chat, or open the whole account inside Telegram.',
      'Web: the same account in a browser, with statements and spending by month.',
      'Phone: one app for iPhone, iPad and Android, written and tested. It does every account action of the website and waits for our store accounts.',
      'Sign-in with Telegram, an email link or a passkey, which is your finger, face or device PIN.'
    ] },
    { kind: 'points', title: 'How we answer people', points: [
      'One inbox for Telegram, website chat, account support, cases and social media, with the longest wait first.',
      'Software agents, one for each team role. The support agent answers simple questions. The others prepare work for a person.',
      'Lost money, a blocked card or fraud always goes to a person at once.',
      'An agent cannot move money, change a card or a limit, or decide a case. Each agent stays off until an Admin starts it.',
      'Every team member trains in our academy, with a guide for each role.'
    ] },
    { kind: 'points', title: 'How people find us', points: [
      'Search pages about coins, networks, top-ups, places and comparisons. Each fact has a source and a date.',
      'Social posts planned a month ahead. A person approves the exact text before it goes out.',
      'Referrals: cardholders earn a share of what their friends spend, paid to their card balance.',
      'A growth desk for the jobs of the week, sites that link to us, community posts and planned campaigns.',
      'A lead report that shows which source brings people, and what became of them.'
    ] },
    { kind: 'figures', title: 'Search reach', figures: [
      { label: 'Coins and tokens with a page on our site', value: '10,220', source: 'our own count of the coin list' },
      { label: 'Visits from search', value: 'to confirm', source: 'search reports, once the site is open' }
    ], note: 'A page is offered to search engines only after it passes our quality rules.' },
    { kind: 'points', title: 'Safety', points: [
      'The team signs in with a second step. Money settings and larger refunds need two Admins.',
      'Every sensitive action is written to a log that shows if a line was changed later.',
      'Referral pay between linked accounts is held until a person has looked at it.',
      'Our own security review and a second review of money and sign-in were done in November and December 2026. The findings were fixed.',
      'A person can delete the account alone. It closes after 30 days and personal data is erased.'
    ], note: 'These were our own reviews. An outside security test is still to be booked.' },
    { kind: 'points', title: 'Revenue model', points: [
      'The top-up fee: 4 percent of every top-up.',
      'Paid tiers: Truffle at $99 a year, Vault at $799 once with 12 months.',
      'Concierge: a margin on discounted services that cardholders buy.',
      'Licensing: a monthly invoice to businesses that run the concierge under their own brand. The monthly amount is to confirm.',
      'Our share of what shops pay when a card is used, and the cost of the issuer: to confirm with the issuer.'
    ] },
    { kind: 'points', title: 'The books', points: [
      'The card business, concierge sales and licences are booked by themselves, at the exchange rate of the day.',
      'Bills need a second Admin before they are paid.',
      'We see income, costs and margin for each cardholder and each sign-up month.',
      'Each month we can publish what we owe cardholders and what we hold.'
    ] },
    { kind: 'points', title: 'Where we are today', points: [
      'Built and tested: the card platform, the Telegram bot, the website, the phone app, the team portal and the concierge.',
      'Not open to the public yet.',
      'Waiting for: our own server, the live connection to the card issuer, and our app store accounts.'
    ] },
    { kind: 'figures', title: 'Traction', figures: [
      { label: 'Cardholders', value: 'to confirm', source: 'our account list, once we are open' },
      { label: 'Top-ups in a month', value: 'to confirm', source: 'our books, once we are open' },
      { label: 'Concierge orders', value: 'to confirm', source: 'our order list, once we are open' }
    ] },
    { kind: 'points', title: 'What comes next', points: [
      'Open the website and the bot on our own server.',
      'Connect the live card issuer and issue the first cards.',
      'Send the phone app to the two app stores.',
      'Sign the first licensed partner business.',
      'Phone wallets, when the issuer supports them.'
    ] },
    { kind: 'points', title: 'Risks we name', points: [
      'We depend on one card issuer and its connection.',
      'An app store may refuse a crypto card app. The website and Telegram work without one.',
      'Rules for crypto cards differ by country and can change.',
      'The plan earns money only if the issuer costs less for each dollar than what is left of our fee. That cost is to confirm.'
    ] },
    { kind: 'text', title: 'The ask', body: 'The amount, its use and the terms are to confirm.' },
    { kind: 'updates', title: 'Latest updates', count: 3 }
  ]
};
