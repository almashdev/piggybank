// The text of the About, How it works and Fees pages, in one place. The site pages (src/app/(site)/...) and the app's
// src/server/mobile-public-pages.ts both import it, so a text edit here changes the site and the app together.
// A paragraph is a list of parts: plain text, or a link ({ label, href }).
export type Part = string | { label: string; href: string };
export type Para = readonly Part[];
const L = (label: string, href: string): Part => ({ label, href });

export const ABOUT = {
  title: 'About PiggyBank, the crypto card',
  description: 'Who runs PiggyBank, what the card does and does not do, how support works in Telegram and how we keep this website free of trackers.',
  h1: 'Spend the crypto you already hold',
  lead: 'PiggyBank is a crypto card you top up with crypto and use wherever cards are accepted: virtual or physical, run from one Telegram chat.',
  sections: [
    { h2: 'What the card does', paras: [['You choose a coin and a network in the bot, send to the address it shows, and the balance lands on your card once the network confirms. Then you pay like any card. Your balance and your recent payments are in the bot whenever you want them. See ', L('how it works', '/how-it-works'), ', the ', L('three tiers', '/tiers'), ' and the ', L('coins and networks', '/spend'), ' it takes.']] },
    { h2: 'What it does not do', paras: [['PiggyBank is not an exchange, a wallet for holding savings or an investment product, and nothing here tells you what to buy, sell or hold. The card is provided by our card issuer, which keeps the card details; this website never sees a card number.']] },
    { h2: 'People, not just a bot', paras: [['Every message in the Telegram bot lands in our team inbox and our team replies. Simple questions may get an automated answer first, and you can ask for a person at any time. Outside support hours the bot tells you so, and we answer when support opens.']] },
    { h2: 'Open about costs', paras: [['There is one fee, taken when you top up. It and every other price, zeros included, are on the ', L('fees and limits page', '/fees'), '. Your wallet pays the network fee of the coin you send.']] },
    { h2: 'A quiet website', paras: [['This site runs no advertising trackers and counts visits on its own server. Read the ', L('privacy notice', '/legal/privacy'), ' and the ', L('common questions', '/faq'), ', or ', L('contact us', '/contact'), '.']] }
  ] as ReadonlyArray<{ h2: string; paras: ReadonlyArray<Para> }>
};

export const HOW = {
  title: 'How the PiggyBank card works',
  description: 'From the Telegram bot to your first payment: how to get the PiggyBank card, top it up with crypto and what to check before you send.',
  h1: 'From the bot to your first payment',
  lead: 'Everything happens in one Telegram chat. Here is each step and what to check on the way.',
  checkHeading: 'What to check before you send crypto',
  checks: [
    ['The coin and the network in your wallet match the ones the bot shows. A transfer on another network does not arrive.'],
    ['You copied the address from the bot this time, and its first and last characters match.'],
    ['You read the fee your wallet shows. That network fee is charged by the network, on top of anything on our ', L('fees page', '/fees'), '.'],
    ['If the route is new to you, send a small amount first.']
  ] as ReadonlyArray<Para>,
  outro: ['See the ', L('coins and networks', '/spend'), ' the card accepts, or read the ', L('common questions', '/faq'), '.'] as Para
};

export const FEES = {
  title: 'PiggyBank card fees and limits',
  description: 'Every price of the PiggyBank card on one page: the top-up fee, what is free, tier prices and spending limits, with a calculator for your own amount.',
  h1: 'One fee, when you top up',
  lead: 'Paying, declined payments, refunds and disputes are $0. Work out your own amount, then see every other price there is.',
  emptyText: 'The prices are loading slowly. The bot shows the exact cost before you send anything, and a person can tell you today\'s numbers.',
  costsHeading: 'Two costs that are never ours',
  costs: [
    ['The network fee for a crypto transfer is charged by the network and shown by your wallet before you confirm. A shop or cash machine may add its own charge, and it tells you before you agree.'],
    ['The smallest top-up differs by coin and network. See ', L('coins and networks', '/spend'), '.']
  ] as ReadonlyArray<Para>,
  factsHeading: 'Checked figures and where they come from',
  cta: 'See a quote in the bot'
};

/** A paragraph as plain text with markdown links, the app's text format. */
export const paraMd = (p: Para): string => p.map((x) => (typeof x === 'string' ? x : `[${x.label}](${x.href})`)).join('');
