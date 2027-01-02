import { conciergePct, feeRows, hours, joinWords, num, pct, tierPrice, usd, type SiteData } from './figures.ts';
import type { Q } from './faq.ts';

// The words of the product pages (tiers, Vault, concierge, refer, compare), written once: the site pages and the phone app both
// print them. Every number comes from the live figures.
export const TITLES = {
  '/tiers': { title: 'Card tiers, points and limits', description: 'Compare the three PiggyBank card tiers side by side: points for each dollar, daily limits, virtual cards, reply times and how to get each one.' },
  '/vault': { title: 'The numbered metal Vault card', description: 'A black metal PiggyBank card, laser engraved with its own number. See which numbers are open, what the Vault tier gives and how to get one.' },
  '/concierge': { title: 'Concierge for cardholders', description: 'Ask a person to book your flights, hotels, cars, rides and subscriptions. You see one price first and pay from your card balance when you accept.' },
  '/refer': { title: 'Refer a friend to the card', description: 'Earn a share of what your friends spend with their PiggyBank card. See the share for each tier, the payout dates and an example from your own numbers.' },
  '/guides': { title: 'Guides to spending crypto by card', description: 'Short written guides for the PiggyBank card: how the fee works, which network to use, declined payments, refunds, a lost card, tiers and concierge.' },
  '/compare': { title: 'What to ask any crypto card', description: 'Nine questions to ask before you pick a crypto card, with our own answers and numbers beside them, and our coins and networks compared.' }
} as const;

export const TIERS = { h1: 'Three cards, one fee', lead: (d: SiteData) => `The ${pct(d.fee_bps)} top-up fee is the same on every tier. What changes is how many points you earn, how much you can spend and how fast a person replies.` };
export const tierFaq = (d: SiteData): Q[] => { const [first, ...rest] = d.tiers; const paid = rest.filter((t) => t.price_cents && t.spend_90d_cents); return [
  { question: 'How do I move up a tier?', answer: `${paid.map((t) => `${t.name}: spend ${usd(t.spend_90d_cents)} in 90 days, or pay ${tierPrice(t)}`).join('. ')}. The bot tells you as soon as you qualify.` },
  { question: 'What happens if I spend less later?', answer: `You keep the tier for ${num(d.grace_days)} more days. After that you go back to the tier your spending matches${first ? `, never lower than ${first.name}` : ''}. Your points stay yours.` },
  { question: 'When can I use my points?', answer: `${num(d.unlock_days)} days after a purchase settles, from ${num(d.min_redeem)} points. Each one is worth ${d.point_cents} cents on your card. They expire only after ${num(d.expiry_months)} months without a card payment, and we tell you 30 days before.` }
]; };

export const VAULT = {
  h1: 'One hundred cards. Yours has a number.', lead: 'Vault is our top card: black metal, laser engraved, numbered. The number is yours for as long as you hold the card.',
  points: (d: SiteData): Array<[string, string]> => { const t = d.tiers.find((x) => x.key === 'vault'); return t ? [
    [`${num(t.rate)} points per $1`, t.cap_pts === null ? 'With no cap on what you earn in a month.' : `Up to ${num(t.cap_pts)} points a month.`],
    [`${usd(t.day_cents)} a day`, `Up to ${usd(t.tx_cents)} in one payment and ${usd(t.month_cents)} a month.`],
    [`${t.virtual_max} virtual cards`, t.disposable ? 'Plus single-use cards that end after one payment.' : 'Each with its own limit.'],
    [`A reply within ${hours(t.support_hours)}`, 'The first answer from a person.']] : []; }
};
export const vaultGet = (d: SiteData): string => { const t = d.tiers.find((x) => x.key === 'vault'); return t ? `${t.spend_90d_cents ? `Spend ${usd(t.spend_90d_cents)} in 90 days and it is free. ` : ''}${t.price_cents ? `Or pay ${tierPrice(t)}: that covers the metal card${t.term_days ? ` and ${Math.round(t.term_days / 30.4)} months of Vault` : ''}.` : ''}` : ''; };

export const CONCIERGE = {
  h1: 'Tell a person what you need booked', lead: 'Send the dates and the budget. The concierge comes back with one price, and you decide.',
  /** Said on the page while the concierge is switched off: the page is offered to search all the same. */
  closed: 'Requests are closed right now. This is how it works when they open.',
  covers: ['Flights', 'Hotels', 'Homes to stay in', 'Food delivery', 'Rides', 'Car hire', 'Black cars', 'Subscriptions'],
  steps: (d: SiteData) => [
    { title: 'Ask', body: 'Open Concierge in the bot or in your account. Say what, when, for how many, and what you would like to spend.' },
    { title: 'See one price', body: `You get the public price and your price next to each other${conciergePct(d) === null ? '' : `. We aim for ${conciergePct(d)}% under the public price`}. The offer shows how long it is good for.` },
    { title: 'Accept, or walk away', body: 'Nothing is charged until you accept. Pay from your card balance, with points, or both. The booking details arrive in the same chat.' }]
};
export const conciergeFaq = (d: SiteData): Q[] => [
  { question: 'Is the saving always the same?', answer: `${conciergePct(d) === null ? 'No.' : `We aim for ${conciergePct(d)}% under the public price at the time of the quote.`} It depends on what is open for your dates, so the price in the quote is the one that counts.` },
  { question: 'Can I pay with points?', answer: `Yes. A point is worth ${d.concierge_multiplier} times as much here as on your card.` },
  { question: 'What if I change my mind?', answer: 'Cancel any time before you pay and nothing is charged. If an order you paid for cannot be fulfilled, the money and the points go back to your balance.' }
];

export const REFER = {
  h1: 'Friends spend, you earn a share', lead: 'Send your link. When a friend uses their card, a share of what they spend lands on yours, for as long as you both have one.',
  steps: (d: SiteData) => [
    { title: 'Share your link', body: 'It is in the bot under Referral, and in your account. Your friend opens it and gets their own card.' },
    { title: 'They use the card', body: `A friend counts once they have spent $${num(d.referral.active_usd)}. You see how many friends are active, never who bought what.` },
    { title: 'You get paid', body: `Your share is added to your card balance within ${num(d.referral.due_days)} days of each settled purchase.` }]
};
export const referFaq = (d: SiteData): Q[] => [
  { question: 'How much do I earn?', answer: `${joinWords(d.tiers.map((t) => `${pct(t.referral_bps)} of your friends' spending on ${t.name}`))}. Your own tier sets the share.` },
  { question: 'Does my friend pay more?', answer: `No. Your friend pays the same ${pct(d.fee_bps)} top-up fee as everybody else.` },
  { question: 'Is there a second level?', answer: 'No. You earn from the friends you invite, and that is all there is to it.' }
];

/** The questions to put to any crypto card, with our own answers. No other card is named and no claim is made about one. */
export const askAnyCard = (d: SiteData): Array<{ ask: string; ours: string; href: string }> => [
  { ask: 'What does it cost to add money?', ours: `${pct(d.fee_bps)}, shown before you send. Nothing is added to the exchange rate.`, href: '/fees' },
  { ask: 'What does it cost to pay?', ours: `$0. ${d.fx}`, href: '/fees' },
  { ask: 'What does a decline, a refund or a dispute cost?', ours: '$0 for each, whatever the outcome.', href: '/fees' },
  { ask: 'Do I have to hold a token to get the good rates?', ours: 'No. Tiers depend on what you spend, or a price you can see.', href: '/tiers' },
  { ask: 'What are the limits?', ours: `${d.tiers.map((t) => `${usd(t.day_cents)} a day on ${t.name}`).join(', ')}.`, href: '/tiers' },
  { ask: 'Who answers when something goes wrong?', ours: `A person, within ${joinWords(d.tiers.map((t) => hours(t.support_hours)), 'or')} depending on your tier.`, href: '/transparency' },
  { ask: 'How long do I have to dispute a payment?', ours: `${num(d.dispute_days)} days from the day it settled.`, href: '/guides/refunds-and-disputes' },
  { ask: 'Where is my balance held?', ours: d.custody || 'The Transparency page says where.', href: '/transparency' },
  { ask: 'What happens to my money if the card closes?', ours: `${num(d.wind_down_days)} days' notice, then ${num(d.wind_down_months)} months to take your balance out.`, href: '/transparency' }
];
export const feeFaq = (d: SiteData): Q[] => [
  { question: 'Why is it more than the fee times the amount?', answer: `When you name the amount you want on the card, the fee is ${pct(d.fee_bps)} of what you send, not of what arrives. The calculator shows both ways round.` },
  { question: 'Who else can charge me?', answer: 'Your wallet pays the network fee of the coin you send. A cash machine or a shop can add its own charge, and it shows that before you agree.' },
  { question: 'Can the fee change?', answer: 'If it ever does, this page and the bot show the new fee before you top up.' }
];
export { feeRows };
