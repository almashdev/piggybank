import type { SiteSeo } from '@almash/kit/src/seo/config.ts';

export const ORIGIN = (process.env.APP_URL ?? 'https://piggybank.cards').replace(/\/+$/, '');
export const SITE: SiteSeo = { origin: ORIGIN, name: 'PiggyBank', titleSuffix: ' | PiggyBank', locale: 'en', defaultImage: '/og?title=PiggyBank', logo: '/icon.svg' };

/** The fixed public pages, in sitemap and footer order. Programmatic pages come from the database. */
export const FIXED_PAGES: ReadonlyArray<{ path: string; name: string; note: string }> = [
  { path: '/', name: 'Home', note: 'What the card is and how to get it' },
  { path: '/how-it-works', name: 'How it works', note: 'From the Telegram bot to your first payment' },
  { path: '/fees', name: 'Fees and limits', note: 'The published fee schedule' },
  { path: '/in', name: 'Countries', note: 'The card by country, offered worldwide' },
  { path: '/faq', name: 'Questions', note: 'Common questions with plain answers' },
  { path: '/transparency', name: 'Transparency', note: 'Fees, custody, account actions and support times, in numbers' },
  { path: '/status', name: 'Service status', note: 'Card payments, top-ups, the bot and the website, live' },
  { path: '/about', name: 'About', note: 'What the card does and does not do, and how support works' },
  { path: '/guide', name: 'Cardholder guide', note: 'Get the card, top it up and get help, step by step' },
  { path: '/spend', name: 'Coins and networks', note: 'Which coins and networks top up the card' },
  { path: '/crypto', name: 'Crypto by coin', note: 'Plan a card top-up for the coin you hold' },
  { path: '/compare', name: 'Compare cards', note: 'PiggyBank beside other crypto cards' },
  { path: '/reviews', name: 'Reviews', note: 'What cardholders with a paid order wrote' },
  { path: '/contact', name: 'Contact', note: 'Telegram first, email second' },
  { path: '/play', name: 'Prize game', note: 'A welcome prize when the game is open' },
  { path: '/careers', name: 'Careers', note: 'Open roles' },
  { path: '/support', name: 'Support', note: 'Where to write, and how fast a person answers' },
  { path: '/cardholder-terms', name: 'Cardholder terms', note: 'The terms you accept before you get a card' },
  { path: '/rewards-terms', name: 'Points terms', note: 'What points are worth, when they unlock and when they expire' },
  { path: '/freeze-policy', name: 'Account actions', note: 'When an account is restricted, what you see and how fast we decide' },
  { path: '/delete-account', name: 'Delete your account', note: 'What is erased, what stays and how to stop it' },
  { path: '/legal/privacy', name: 'Privacy', note: 'What we collect and why' },
  { path: '/legal/terms', name: 'Terms', note: 'Terms of use for this site' },
  { path: '/legal/cancellation', name: 'Cancellation', note: 'How to cancel and when money goes back' },
  { path: '/legal/cookies', name: 'Cookies', note: 'The cookies this site sets' }
];
/** Programmatic prefixes: outside the core crawl scope until Admin opens the scope. */
export const PROGRAMMATIC = /^\/(spend|top-up|compare|alternatives)\/./;
