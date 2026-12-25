import { conciergePct, hours, joinWords, num, pct, tierPrice, topUp, usd, type SiteData } from './figures.ts';
import { FAQ } from './faq-base.ts';

// The questions page, in groups. The answers with a number are written from the live figures; without them the page keeps the
// general answers. The site, the phone app, the search and the answer-engine files all read this one list.
export interface Q { question: string; answer: string }
export interface Group { id: string; title: string; items: Q[] }

/** "ukraine-crimea" to "Crimea": the setting holds page names, a person reads place names. */
export const placeName = (slug: string): string => slug.replace(/^ukraine-(?=.)/, '').replace(/-city$/, '').split('-').map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');
export const placeNames = (slugs: readonly string[]): string => joinWords([...new Set(slugs.map(placeName))]);
export const shipsTo = (codes: string): string[] => { const n = new Intl.DisplayNames(['en'], { type: 'region' }); return codes.split(',').map((c) => c.trim()).filter((c) => /^[A-Z]{2}$/.test(c)).map((c) => n.of(c) ?? c); };

const base = (question: string): Q => FAQ.find((x) => x.question === question)!;
export function faqGroups(d: SiteData | null): Group[] {
  if (!d) return [{ id: 'basics', title: 'The basics', items: [...FAQ] }];
  const q = topUp('target', 100_000, d.fee_bps), coins = [...new Set(d.assets.map((a) => a.symbol))], cp = conciergePct(d), top = d.tiers[d.tiers.length - 1], first = d.tiers[0];
  const g = (id: string, title: string, items: Array<[string, string]>): Group => ({ id, title, items: items.map(([question, answer]) => ({ question, answer })) });
  return [
    { id: 'start', title: 'Getting the card', items: [base('What is PiggyBank?'), base('How do I get a card?'), ...g('', '', [
      ['What do you ask for at sign-up?', 'An email address or your Telegram, and your yes to the cardholder terms. We do not ask for or store identity documents. The card issuer may ask for more in a few cases, listed on the Non-KYC card page.'],
      ['Is it a debit card?', 'It works like one: you pay with money that is already on the card. The exact word is prepaid. There is no credit, no interest and no bill later.'],
      ['Which countries is the card offered in?', `Worldwide${d.restricted.length ? `, with these exceptions: ${placeNames(d.restricted)}` : ''}. The rules on crypto and cards differ from place to place, so check the ones where you live. A physical card ships to ${num(shipsTo(d.physical_countries).length)} countries; a virtual card needs no post.`],
      ['Does it work with Apple Pay or Google Pay?', 'Not yet. You can use the card online and in shops today, and we will say so in the bot when phone wallets are added.'],
      ['Virtual or physical?', `Both. A virtual card is ready in the chat${d.physical_first_usd ? '' : ', and your first physical card is free'}. A replacement physical card costs ${usd(d.physical_usd * 100)}.`]]).items] },
    { id: 'cost', title: 'Cost', items: g('', '', [
      ['What does it cost?', `${pct(d.fee_bps)} when you top up, and nothing after that. Paying, declined payments, refunds and disputes are $0. For $1,000 on the card you send crypto worth ${usd(q.send, true)}. Your wallet pays its own network fee.`],
      ['Is there a fee for paying in another currency?', `${d.fx} The shop shows its price in its own currency and your card balance is in US dollars.`],
      ['Do I pay for a tier?', `${first?.name ?? 'The first tier'} is free. ${d.tiers.filter((t) => t.price_cents).map((t) => `${t.name} is ${tierPrice(t)}, or free when you spend ${usd(t.spend_90d_cents)} in 90 days`).join('. ')}.`]]).items },
    { id: 'topup', title: 'Topping up', items: g('', '', [
      ['Which coins and networks can I top up with?', `${joinWords(coins)}. The Coins and networks page shows every network for each one, with the smallest top-up and the usual time.`],
      ['How long does a top-up take?', `It depends on the network: from under a minute on the fastest to about an hour when Bitcoin is busy. The bot tells you when the network sees your transfer and again when the balance is on the card.`],
      ['What if I send on the wrong network?', 'It does not arrive by itself, and a confirmed transfer cannot be reversed. Send the transaction ID to a person in the bot. We look at where it went and tell you what we find, but we do not promise that it comes back.'],
      ['What if the price moves before my crypto arrives?', `Your rate is held for ${num(d.lock_min)} minutes. After that the top-up uses the live rate, and if that moved more than ${pct(d.rate_move_bps)} against you, we ask before we add it.`]]).items },
    { id: 'pay', title: 'Paying', items: g('', '', [
      ['What are the limits?', d.tiers.map((t) => `${t.name}: up to ${usd(t.day_cents)} a day and ${usd(t.month_cents)} a month`).join('. ') + '. You can set lower limits for each card yourself.'],
      ['Why was my payment declined?', 'The bot tells you the reason and the fix within seconds. The common ones are a balance that is too small, a frozen card, a limit, or a shop that holds more than the price. A decline costs nothing.'],
      ['Why does a petrol station or a hotel hold more than the price?', 'They ask for a larger amount first and charge the real price later. The difference comes back when they do. Keep some extra on the card, or pay inside at a petrol station.'],
      ['How do refunds work?', 'The shop sends the money back to the card, and it lands in your balance. The points for that purchase are taken back in the same share.'],
      ['How do I dispute a payment?', `Open the payment, choose Dispute and pick a reason. It is free, and you have ${num(d.dispute_days)} days from the day it settled. The money comes back only if the dispute is won.`]]).items },
    { id: 'safe', title: 'Safety', items: [...g('', '', [
      ['I lost my card. What now?', `Freeze it with one tap or send /lost in the bot. If it is gone, that card is ended for good and a new virtual card is ready at once, with the same balance.`],
      ['Where is my balance held?', d.custody || 'The Transparency page says where card balances are held.'],
      ['What if PiggyBank ever closes?', `We give ${num(d.wind_down_days)} days' notice and balances can be taken out for ${num(d.wind_down_months)} months after that.`]]).items, base('What does this website keep about me?')] },
    { id: 'more', title: 'Rewards and help', items: [...g('', '', [
      ['What are points worth?', `One point is worth ${d.point_cents} cents on your card. ${first ? `${first.name} earns ${num(first.rate)} for each dollar you spend` : ''}${top && top !== first ? ` and ${top.name} earns ${num(top.rate)}` : ''}. You can use them ${num(d.unlock_days)} days after a purchase settles, from ${num(d.min_redeem)} points.`],
      ['What is the concierge?', `A person who books flights, hotels, cars and more for you${cp === null ? '' : `, aiming for ${cp}% under the public price`}. You see one price first and nothing is charged until you accept it.`],
      ['How fast does a person reply?', `The first reply comes within ${joinWords(d.tiers.map((t) => `${hours(t.support_hours)} on ${t.name}`))}.`]]).items, base('Do I talk to a person?'), base('Is this investment advice?')] }
  ];
}
export const faqAll = (d: SiteData | null): Q[] => faqGroups(d).flatMap((x) => x.items);
/** The five the home page shows. */
export const faqHome = (d: SiteData | null): Q[] => { const all = faqAll(d); const want = ['What does it cost?', 'Which countries is the card offered in?', 'Which coins and networks can I top up with?', 'I lost my card. What now?', 'Do I talk to a person?']; return want.map((w) => all.find((x) => x.question === w)).filter((x): x is Q => !!x); };
