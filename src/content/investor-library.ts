// What an investor can read in the portal: the business plan, the forecast template and the feature deck, written from this
// repo. Every fact names where it comes from. A number nobody has confirmed is "to confirm", never a guess: the forecast is
// a template the owner fills in. The pitch deck is src/content/deck.ts. No other company is named here.
import { deck } from './deck.ts';

export type Part = { h: string; p?: string[]; list?: string[]; table?: { head: string[]; rows: string[][] }; source?: string };
export interface Doc { slug: string; title: string; kind: string; lead: string; asOf: string; parts: Part[] }
export const AS_OF = '2026-12-24';
const C = 'to confirm';
const SPEC = 'docs/product/CARD_SPEC.md', R5 = 'docs/releases/r5-card.md', R6 = 'docs/releases/r6.md';

export const PLAN: Doc = {
  slug: 'business-plan', title: 'Business plan', kind: 'Business plan', asOf: AS_OF, lead: 'What PiggyBank sells, to whom, how it earns, how it runs and what is still open.',
  parts: [
    { h: 'In short', p: ['PiggyBank is a crypto card that people order, top up and control in Telegram and in a web account. One fee is charged, on top-ups, and it is shown before every payment.', 'A concierge service sells discounted services to cardholders, paid in crypto, and is licensed to other businesses under their own brand.'], source: `${R5}, ${SPEC} section 3` },
    { h: 'The customer and the problem', list: ['People who hold crypto want to spend it at ordinary shops without hidden costs.', 'The loudest complaint in this market is frozen money and silent support. PiggyBank answers with a written policy, a case with dates for every account action, and a public status page.', 'Businesses want to offer their customers perks without building the software.'], source: `${SPEC} sections 1 and 2` },
    { h: 'The card platform', list: ['A money ledger in our own database: every movement is a balanced entry.', 'Top-ups in crypto with the rate locked for 15 minutes and the fee shown first.', 'Freeze in one tap, limits, blocked kinds of shop, single-use cards, a lost card flow and a holiday pause.', 'Points on settled spend, used as card balance, at the concierge or for merch.', 'Free disputes with a timeline, monthly statements, spend by category.', 'Card numbers, security codes and PINs stay with the issuer and are never stored by us.'], source: R5 },
    { h: 'Tiers and prices', table: { head: ['Tier', 'How to get it', 'Points per $1', 'Price'], rows: [['Piglet', 'On sign-up', '1', 'Free'], ['Truffle', '$5,000 settled spend in 90 days, or paid', '2', '$99 a year'], ['Vault', '$25,000 settled spend in 90 days, or paid, while one of the 100 numbered cards is free', '4', '$799 once, with 12 months']] }, p: ['One point is worth $0.005 as card balance. The funding fee is 4 percent of a top-up. A physical replacement card is $15.'], source: `${SPEC} section 3.1 and section 8, owner decisions` },
    { h: 'How it earns', list: ['The 4 percent funding fee on top-ups.', 'Paid tiers and replacement cards.', 'A margin on concierge orders and monthly licence invoices to businesses that use the concierge under their own brand.', `The share of card interchange: ${C} with the issuer.`], source: `${SPEC} section 3.2 and docs/handoff/BUILD_PLAN.md, release R4` },
    { h: 'How people find it', list: ['Search pages on coins, networks, top-ups and comparisons, each fact with its source.', 'Referrals: cardholders earn a share of their friends\' settled spend, paid into the card balance.', 'Social posts approved by a person before they go out.', 'The Telegram bot as the front door.'], source: `docs/handoff/SEO_PAGES.md, ${SPEC} sections 3.8 and 7` },
    { h: 'How it runs', list: ['One inbox for Telegram, website chat, support, cases and social, with the longest wait first.', 'Money changes above a set amount need a second Admin.', 'Every sensitive action is in an audit log that shows if a line was changed.', 'Its own server, database, backups and accounts, shared with no other business.'], source: `${R6}, docs/changes` },
    { h: 'What is still open', table: { head: ['Question', 'State'], rows: [['Live connection to the card issuer', 'Waits for the issuer to share its API'], ['Issuer cost per dollar and per card', C], ['Apple Pay and Google Pay', 'Wait for the issuer'], ['Cardholders, volume, revenue', `${C}, once live`], ['Amount to raise and its use', `${C} with the owner`]] }, source: 'docs/handoff/OPEN_QUESTIONS.md, docs/product/ISSUER_REQUIREMENTS.md' }
  ]
};
export const FORECAST: Doc = {
  slug: 'forecast', title: 'Financial forecast, template', kind: 'Financial forecast', asOf: AS_OF, lead: 'The lines and the sums of the forecast. Known prices are filled in. Every other cell says to confirm until a real number is agreed.',
  parts: [
    { h: 'Known prices', table: { head: ['Item', 'Value'], rows: [['Funding fee on a top-up', '4 percent'], ['Truffle', '$99 a year'], ['Vault', '$799 once, with 12 months'], ['Physical replacement card', '$15'], ['Cost of one point when used as balance', '$0.005']] }, source: `${SPEC} section 8` },
    { h: 'Numbers to agree', table: { head: ['Input', 'Month 1', 'Month 12', 'Month 24'], rows: ['New cardholders in the month', 'Active cardholders', 'Average top-up per active cardholder', 'Share on Truffle', 'Vault cards sold', 'Concierge orders', 'Average margin on an order', 'Licensees', 'Monthly licence'].map((k) => [k, C, C, C]) } },
    { h: 'Income, line by line', table: { head: ['Line', 'How it is worked out'], rows: [['Funding fees', 'Active cardholders x average top-up x 4 percent'], ['Paid tiers', 'New Truffle x $99 + Vault sold x $799'], ['Concierge margin', 'Orders x average margin'], ['Licences', 'Licensees x monthly licence'], ['Interchange share', `Settled spend x the issuer's share (${C})`]] } },
    { h: 'Costs, line by line', table: { head: ['Line', 'How it is worked out'], rows: [['Points', 'Settled spend x points per dollar x $0.005, by tier'], ['Referral earnings', 'Settled spend of referred people x 0.25, 0.40 or 0.60 percent, by tier'], ['Issuer costs', `Per card, per payment and per month: ${C}`], ['Checks on deposits', `Deposits x price per check: ${C}`], ['Servers, email and tools', C], ['People', C], ['Marketing', C]] }, source: `${SPEC} sections 3.1, 3.2 and 3.8` },
    { h: 'The first test', p: ['At the prices above, a Vault cardholder who spends one dollar costs up to 2 cents in points and up to 0.6 cents in referral earnings, against 4 cents of funding fee on the dollar topped up, before the issuer\'s costs. The plan holds only if the issuer\'s cost per dollar is below what is left. That cost is to confirm.'], source: `${SPEC} section 3.2, owner decision D2` }
  ]
};
export const FEATURES: Doc = {
  slug: 'features', title: 'Feature deck', kind: 'Feature deck', asOf: AS_OF, lead: 'What is built, by the person who uses it.',
  parts: [
    { h: 'For a cardholder', list: ['Sign-up in the Telegram bot, web sign-in approved in the bot.', 'Top-up quote with the fee and the locked rate before an address is shown.', 'Freeze, limits, blocked shops, single-use cards, lost card flow.', 'Card details for 60 seconds on the issuer\'s own secure screen, after the PIN.', 'Points, tiers, referrals and an opt-in leaderboard.', 'Disputes with receipts, statements in CSV and PDF, spend by category.', 'A physical card with tracking; the address is deleted 90 days after delivery.'], source: `${R5}, ${R6}` },
    { h: 'For the team', list: ['Today: one list of everything that waits for a person, in the order to do it.', 'One inbox for Telegram, website chat, support, cases and social.', 'One page per cardholder: summary, money, cards, cases, notes and actions.', 'Hot leads with the reason they are hot.', 'Saved replies, drafts and keys for the most used actions.'], source: 'docs/changes, migration 0071' },
    { h: 'For an Admin', list: ['A health strip with seven lights.', 'Settings with search and one Save; every change is logged.', 'A second Admin for money above a set amount.', 'Social posts approved together, on a week calendar.', 'Interviews, documents to sign with a signed PDF and a certificate.', 'Accounting with entries that cannot be changed, only reversed.'], source: 'docs/changes, migrations 0021, 0049 and 0071' },
    { h: 'For a partner business', list: ['Its own offers, requests, quotes and invoices.', 'A widget for its own site.', 'White label with its own brand, under licence.'], source: 'docs/releases/r3.md, docs/releases/r4.md' },
    { h: 'Safety', list: ['Two-step sign-in for the team.', 'Every deposit is checked on chain before it is credited.', 'Referral payouts between linked accounts are held for review.', 'A public status page and a transparency page.'], source: `${R5}, ${R6}` }
  ]
};
export const LIBRARY: Doc[] = [PLAN, FORECAST, FEATURES];
/** Everything an investor can read here, the pitch deck included. */
export const READING = [...LIBRARY.map((d) => ({ slug: d.slug, title: d.title, lead: d.lead, asOf: d.asOf })), { slug: 'pitch-deck', title: 'Pitch deck', lead: 'PiggyBank slide by slide: the problem, the answer, the product, the money and the risks.', asOf: deck.asOf ?? AS_OF }];
