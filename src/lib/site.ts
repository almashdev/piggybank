import type { SiteSeo } from '@almash/kit/src/seo/config.ts';

export const ORIGIN = (process.env.APP_URL ?? 'https://piggybank.cards').replace(/\/+$/, '');
export const SITE: SiteSeo = { origin: ORIGIN, name: 'PiggyBank', titleSuffix: ' | PiggyBank', locale: 'en', defaultImage: '/og?v=home', logo: '/icon-512.png' };

/** The fixed public pages, in sitemap order. Programmatic pages and guides come from the database. `changed` is the day the page's own
 *  text last changed: edit it with the page (the sitemap reports it). A `priced` page also changes when a live figure does. `words` are
 *  what people type for it in the site search. */
export const FIXED_PAGES: ReadonlyArray<{ path: string; name: string; note: string; changed: string; priced?: true; words: string }> = [
  { path: '/', name: 'Home', note: 'What the card is and how to get it', changed: '2026-12-25', priced: true, words: 'card buy get' },
  { path: '/how-it-works', name: 'How it works', note: 'From the Telegram bot to your first payment', changed: '2026-12-24', words: 'start steps freeze controls virtual card' },
  { path: '/fees', name: 'Fees and limits', note: 'Every price of the card, with a calculator', changed: '2026-12-24', priced: true, words: 'cost price charge free fx foreign usdt usdc btc bitcoin crypto top up' },
  { path: '/non-kyc-crypto-card', name: 'Non-KYC card', note: 'What we ask for at sign-up, and when more can be asked', changed: '2026-12-25', priced: true, words: 'kyc identity passport documents verification sign up' },
  { path: '/virtual-crypto-card', name: 'Virtual card', note: 'A card for paying online, ready in the chat', changed: '2026-12-25', priced: true, words: 'virtual online single-use disposable debit' },
  { path: '/crypto-debit-card', name: 'Crypto debit card', note: 'How a crypto debit card works, what it costs and how it differs', changed: '2026-12-25', priced: true, words: 'debit prepaid credit difference' },
  { path: '/physical-card', name: 'Physical card', note: 'Price, looks and the countries we post to', changed: '2026-12-25', priced: true, words: 'plastic shipping post delivery order replacement' },
  { path: '/licensing', name: 'Licensing', note: 'Run the concierge under your own brand', changed: '2026-12-25', words: 'business partner white label widget api' },
  { path: '/tiers', name: 'Tiers and rewards', note: 'Piglet, Truffle and Vault side by side, with a points calculator', changed: '2026-12-24', priced: true, words: 'tier level points cashback rewards limits upgrade' },
  { path: '/vault', name: 'The Vault card', note: 'The numbered metal card and which numbers are open', changed: '2026-12-24', priced: true, words: 'metal black numbered engraved tier' },
  { path: '/concierge', name: 'Concierge', note: 'A person who books travel, stays and more for cardholders', changed: '2026-12-24', priced: true, words: 'flights hotels cars rides discount booking travel' },
  { path: '/refer', name: 'Refer a friend', note: 'Earn a share of what your friends spend', changed: '2026-12-24', priced: true, words: 'referral invite link earn affiliate' },
  { path: '/spend', name: 'Coins and networks', note: 'Which coins and networks top up the card', changed: '2026-12-24', priced: true, words: 'bitcoin ethereum usdt usdc tron solana deposit' },
  { path: '/crypto', name: 'Find your coin', note: 'Can your coin top up the card, and what to do if it cannot', changed: '2026-12-24', words: 'token crypto coin list' },
  { path: '/in', name: 'Countries', note: 'Where the card is offered, by country', changed: '2026-12-24', words: 'country where available travel abroad' },
  { path: '/compare', name: 'Compare', note: 'Nine questions for any crypto card, and our coins and networks compared', changed: '2026-12-24', priced: true, words: 'versus vs alternative best other cards' },
  { path: '/faq', name: 'Questions', note: 'Common questions with plain answers', changed: '2026-12-25', priced: true, words: 'help apple pay google pay faq' },
  { path: '/answers', name: 'Answers', note: 'Ten questions people ask before they pick a crypto card', changed: '2027-01-02', priced: true, words: 'which best how much why ask' },
  { path: '/guides', name: 'Guides', note: 'Written guides on fees, networks, declines, refunds and more', changed: '2026-12-24', words: 'help articles learn how to' },
  { path: '/guide', name: 'Cardholder guide', note: 'Get the card, top it up and get help, step by step', changed: '2026-11-26', words: 'manual instructions help' },
  { path: '/status', name: 'Service status', note: 'Card payments, top-ups, the bot and the website, live', changed: '2026-12-24', words: 'down outage working problem' },
  { path: '/transparency', name: 'Transparency', note: 'Fees, custody, account actions and support times, in numbers', changed: '2026-12-24', priced: true, words: 'safe safety custody reserves trust' },
  { path: '/about', name: 'About', note: 'What the card does and does not do, and how support works', changed: '2026-12-25', words: 'company who team' },
  { path: '/contact', name: 'Contact', note: 'Telegram first, email second', changed: '2026-12-24', words: 'support person help email message' },
  { path: '/reviews', name: 'Reviews', note: 'What cardholders with a paid order wrote', changed: '2026-11-26', words: 'rating stars opinions' },
  { path: '/play', name: 'Games', note: 'A welcome prize when the draw is open, and a game about networks', changed: '2026-12-24', words: 'game prize win' },
  { path: '/careers', name: 'Careers', note: 'Open roles', changed: '2026-11-26', words: 'jobs work hiring' },
  { path: '/support', name: 'Support', note: 'Where to write, and how fast a person answers', changed: '2026-12-24', priced: true, words: 'help person agent message reply hours' },
  { path: '/cardholder-terms', name: 'Cardholder terms', note: 'The terms you accept before you get a card', changed: '2026-12-24', priced: true, words: 'agreement rules limits disputes' },
  { path: '/rewards-terms', name: 'Points terms', note: 'What points are worth, when they unlock and when they expire', changed: '2026-12-24', priced: true, words: 'rewards expiry redeem value' },
  { path: '/freeze-policy', name: 'Account actions', note: 'When an account is restricted, what you see and how fast we decide', changed: '2026-12-24', priced: true, words: 'freeze frozen blocked hold case' },
  { path: '/delete-account', name: 'Delete your account', note: 'What is erased, what stays and how to stop it', changed: '2026-12-24', priced: true, words: 'close remove erase data' },
  { path: '/legal/privacy', name: 'Privacy', note: 'What we collect and why', changed: '2026-12-24', words: 'data gdpr delete' },
  { path: '/legal/terms', name: 'Terms', note: 'Terms of use for this site', changed: '2026-12-24', words: 'rules conditions' },
  { path: '/legal/cancellation', name: 'Cancellation', note: 'How to cancel and when money goes back', changed: '2026-11-26', words: 'refund cancel money back' },
  { path: '/legal/cookies', name: 'Cookies', note: 'The cookies this site sets', changed: '2026-12-24', words: 'tracking consent' }
];
