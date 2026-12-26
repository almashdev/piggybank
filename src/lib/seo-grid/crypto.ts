import { join } from 'node:path';
import { loadCoins, type Coin } from '@almash/kit/crypto-coins';
import { placeTitle } from '@almash/kit/src/seo/place-titles.ts';
import type { PlaceCtx } from './places.ts';
import { FORBIDDEN } from './text.ts';

// The coin grid (REQ-080): /crypto/<coin>[/<reason>[/<feature>]][/in/<place>]. Coins come from the shared kit list (about 10,800), reasons
// are why a person would want a crypto card, features are what the card service gives. A page is built when asked for; nothing is stored
// per page. Text describes how to plan a top-up. It never says a merchant or a place accepts the card, never states a fee, a limit or a
// rule, and never says a coin is supported: which coins and networks top up the card is the sourced /spend list, linked from the page.
export interface Reason { slug: string; title: string; short: string; situation: string; steps: string[] }
export interface Feature { slug: string; title: string; short: string; with: string; what: string; help: string }
export interface Block { id: string; heading: string; paragraphs: string[] }
export interface Qa { question: string; answer: string }

const R = (slug: string, title: string, short: string, situation: string, steps: string[]): Reason => ({ slug, title, short, situation, steps });
export const REASONS: readonly Reason[] = [
  R('pay-for-travel', 'Paying for travel', 'Travel', 'A trip is booked or coming up, and you want to pay for flights, hotels and daily costs from crypto you already hold.', ['top up before you leave, not at the airport', 'keep a second way to pay in case a payment is declined', 'check the fees page for what applies in another currency']),
  R('pay-for-subscriptions', 'Paying for subscriptions', 'Subscriptions', 'You pay for streaming, software or news every month, and you want those renewals to come from your crypto.', ['list each renewal date and amount', 'keep the renewal amount on the card before the first date', 'cancel a plan you no longer use from the provider']),
  R('shop-online', 'Shopping online', 'Online shopping', 'You buy from online stores and want to pay for orders with a card funded from crypto.', ['check the total in the checkout currency', 'top up for the order total plus a margin for any hold', 'keep the order confirmation until the payment settles']),
  R('pay-for-groceries', 'Paying for groceries', 'Groceries', 'You want everyday shopping to come from the crypto you hold, a little at a time.', ['top up in a weekly amount', 'leave a margin for a hold at the till', 'check the balance in the bot before a large shop']),
  R('pay-for-restaurants', 'Eating out', 'Eating out', 'You want to pay a restaurant bill from crypto, with the tip included.', ['leave room for a tip added after you sign', 'check the balance before the meal', 'keep the receipt until the payment settles']),
  R('book-hotels', 'Booking hotels', 'Hotels', 'You are booking stays and want to know how much to keep on a card for the room and the hold.', ['read how the hotel handles a deposit hold', 'keep a margin above the room price', 'check the balance after check-in']),
  R('book-flights', 'Booking flights', 'Flights', 'A flight is on your list and you want to plan the amount, the currency and the timing of the payment.', ['check the fare in the currency the airline shows', 'top up before the booking page times out', 'check the balance after booking, since a hold can show first']),
  R('rent-a-car', 'Renting a car', 'Car rental', 'A rental needs a card for the price and often a deposit hold, and you want to plan both.', ['read the rental terms for the deposit amount', 'keep the hold amount on top of the price', 'plan how long the hold lasts after the return']),
  R('pay-for-rides', 'Paying for rides', 'Ride hailing', 'You use ride apps and want the fares to come from crypto.', ['expect the app to authorise an estimate first', 'keep a margin above the estimate', 'check the balance after the ride']),
  R('pay-for-software', 'Paying for software and cloud', 'Software and cloud', 'Tools and hosting bill on a cycle, and you want that cost to come from crypto.', ['check the amount in the currency the provider shows', 'keep a month of cost on the card', 'set a reminder before the billing date']),
  R('spend-stablecoins', 'Spending stablecoins', 'Stablecoins', 'You hold stable coins and want to use them for everyday costs without a manual step each time.', ['check which networks the top-up page lists', 'send the amount on the network you chose and no other', 'check the balance after the transfer confirms']),
  R('spend-without-an-exchange', 'Spending from your own wallet', 'Own wallet', 'Your crypto sits in your own wallet, and you want to spend it without moving it through an account at an exchange first.', ['pick the coin and network the top-up page lists', 'send a small test amount first', 'top up the rest once the test arrives']),
  R('keep-spending-separate', 'Keeping spending separate', 'Separate spending', 'You want a card for one purpose, so that its balance and its statements stay apart from everything else.', ['decide what the card is for', 'top up only that amount', 'check the balance in the bot to see what it holds']),
  R('budget-monthly', 'Budgeting by month', 'Monthly budget', 'You want a fixed monthly amount to spend, so that a swing in the coin price does not decide your spending.', ['pick a monthly amount in your own currency', 'top up once a month', 'check what is left before the last week']),
  R('top-up-small-amounts', 'Topping up small amounts', 'Small top-ups', 'You prefer to move a little at a time, and you want to know what that does to the network fee you pay.', ['read the fees page for what applies to a top-up', 'compare one larger transfer with several small ones', 'keep a note of each top-up']),
  R('pay-bills', 'Paying bills', 'Bills', 'Phone, internet and utility bills come every month, and you want to pay them from crypto.', ['check the provider\'s payment page for the methods it lists', 'top up before the due date', 'keep the confirmation of each payment']),
  R('pay-for-education', 'Paying for courses', 'Courses', 'Courses and training bill in one amount or in instalments, and you want to plan the card around that.', ['check the schedule of instalments', 'keep each instalment on the card on its date', 'keep the receipt for each one']),
  R('buy-tickets', 'Buying tickets', 'Tickets', 'Tickets for events sell fast, and checkout gives you only a few minutes to pay.', ['top up before you start the purchase', 'check the total with fees at the last step', 'keep the ticket confirmation']),
  R('pay-for-games', 'Paying for games', 'Games', 'Game platforms and in-app stores take a card for repeat purchases, and you want to plan that spend.', ['set a monthly limit for yourself', 'check the stored card before anyone else uses the account', 'keep the receipts']),
  R('shop-electronics', 'Buying electronics', 'Electronics', 'A larger purchase such as a phone or a laptop needs a larger balance and a clean record.', ['check the price in the store currency', 'keep the order and the receipt', 'expect a larger payment to be reviewed more closely by the store']),
  R('give-donations', 'Giving donations', 'Donations', 'You want to give to a cause from the crypto you hold and keep a record of the gift.', ['check the charity\'s own payment page', 'keep the receipt the charity sends', 'note the date and the amount']),
  R('pay-health-costs', 'Paying health costs', 'Health costs', 'Health and wellness providers often bill after a visit, so the amount arrives later than the appointment.', ['keep the balance in place until the bill arrives', 'ask the provider for an itemised bill', 'keep the receipt']),
  R('buy-for-pets', 'Buying pet supplies', 'Pet supplies', 'Food and supplies for a pet repeat on a schedule, and you want to cover each order.', ['set a reminder to top up before an order ships', 'check the order total', 'keep the confirmation']),
  R('send-a-second-card', 'Planning for a second card', 'Second card', 'You want a card for a family member or a partner, and you want to know how to plan the balance for each.', ['ask in the bot what applies to a second card', 'decide a monthly amount for each card', 'check each balance on its own']),
  R('study-abroad', 'Spending while studying abroad', 'Studying abroad', 'A semester in another country means rent, food and fees in a currency that is not yours.', ['list the costs by currency', 'top up before the term starts', 'keep a second way to pay for a failed payment']),
  R('freelancer-income', 'Spending crypto income', 'Crypto income', 'You are paid in crypto for your work and want to use some of it for daily costs.', ['decide how much to keep as crypto and how much to spend', 'top up from the coin you were paid in, on the network the page lists', 'keep a record of each top-up for your own books']),
  R('digital-nomad', 'Living and working on the road', 'On the road', 'You move between places, and you want one card you can top up from anywhere with an internet connection.', ['ask in the bot about anything that depends on where you are', 'keep a second way to pay', 'check your balance before each move']),
  R('pay-online-services', 'Paying for online services', 'Online services', 'Domains, hosting, design and other online services bill in different currencies, and you want one way to pay for them.', ['check the currency of each invoice', 'top up for the largest invoice first', 'keep the invoices'])
];
const F = (slug: string, title: string, short: string, w: string, what: string, help: string): Feature => ({ slug, title, short, with: w, what, help });
export const FEATURES: readonly Feature[] = [
  F('telegram-bot', 'Everything in the Telegram bot', 'Bot', 'the Telegram bot', 'You request the card, check the balance and ask questions in the PiggyBank Telegram bot, where our team answers.', 'You do not need a long sign-up on a website. The bot is where the card is requested and where our team answers questions about your own case.'),
  F('published-fees', 'Fees and limits that are published', 'Fees', 'published fees and limits', 'The fee schedule and the limits are published on the fees page, with the source and the date for each figure.', 'You can read what applies before you top up, and a figure we cannot source is not shown at all.'),
  F('live-status', 'A live status page', 'Status', 'a live status page', 'A status page shows whether card payments, top-ups, the bot and the website are working right now.', 'If a payment looks wrong, you can check the status page first and see whether the problem is on our side.'),
  F('person-support', 'A person you can reach', 'Support', 'a person you can reach', 'Support is answered by our team in the bot, not by a form that nobody reads. Simple questions may get an automated answer first, and you can ask for a person at any time. The support times are published.', 'Questions about your own case, such as a top-up that has not arrived, go to a person who can look at it.')
];
export const reasonBySlug = (s: string | null | undefined): Reason | null => REASONS.find((x) => x.slug === s) ?? null;
export const featureBySlug = (s: string | null | undefined): Feature | null => FEATURES.find((x) => x.slug === s) ?? null;

// ---- coins ---------------------------------------------------------------------------------------------------------
export type { Coin };
const NATIVE_OK = new Set(['bitcoin', 'ripple', 'cardano', 'dogecoin', 'tron', 'polkadot', 'litecoin', 'bitcoin-cash', 'stellar', 'monero', 'cosmos', 'near', 'algorand', 'hedera-hashgraph', 'internet-computer', 'aptos', 'sui', 'the-open-network', 'kaspa', 'zcash', 'solana', 'ethereum', 'binancecoin', 'avalanche-2', 'matic-network']);
/** Kit coin slug to the slug of the same coin on the sourced /spend pages (pb.seo_coin). Only these have a page to link to. */
export const SPEND_SLUG: Readonly<Record<string, string>> = { bitcoin: 'btc', ethereum: 'eth', solana: 'sol', tron: 'trx', binancecoin: 'bnb', litecoin: 'ltc', dai: 'dai', 'the-open-network': 'ton', tether: 'usdt', 'usd-coin': 'usdc' };
const dir = () => join(process.cwd(), 'node_modules', '@almash', 'kit', 'data', 'crypto-coins');
const WORDS = /\b(guarantee[ds]?|anonymous|untraceable|risk[- ]free|tax[- ]free|moon|pump|rug|\d+x)\b/i;
let cache: { rows: Coin[]; by: Map<string, Coin>; twins: Map<string, string>; names: Map<string, number>; symbols: Map<string, number>; letters: Map<string, Coin[]> } | null = null;
/** A coin is served only when its name and symbol read as plain words: no promise, no price claim, no banned wording. */
export const cleanName = (c: Coin): boolean => !FORBIDDEN.test(`${c.name} ${c.symbol}`) && !WORDS.test(c.name) && /^[\p{L}\p{N} .,'&+()\-:/]+$/u.test(c.name) && /^[\p{L}\p{N}.\-$]+$/u.test(c.symbol);
/** The coins with a network of their own (every NATIVE_OK coin except POL, which is a token on several). */
const ownNetwork = (c: Coin): boolean => NATIVE_OK.has(c.slug) && c.slug !== 'matic-network';
function index() {
  if (cache) return cache;
  const listed = loadCoins(dir()).all().filter(cleanName), kept = new Map<string, Coin>(), twins = new Map<string, string>();
  // the list names a few coins twice (one name and one symbol, a bridged copy): one page each, the entry with its own network or the most networks
  const strong = (c: Coin) => (NATIVE_OK.has(c.slug) ? 1000 : 0) + c.networks.length, twinKey = (c: Coin) => `${c.name.toLowerCase()}|${c.symbol.toLowerCase()}`;
  for (const c of listed) { const o = kept.get(twinKey(c)); if (!o || strong(c) > strong(o)) kept.set(twinKey(c), c); }
  const rows = listed.filter((c) => kept.get(twinKey(c)) === c); for (const c of listed) { const o = kept.get(twinKey(c))!; if (o !== c) twins.set(c.slug, o.slug); }
  const letters = new Map<string, Coin[]>(), names = new Map<string, number>(), symbols = new Map<string, number>(), more = (m: Map<string, number>, k: string) => m.set(k, (m.get(k) ?? 0) + 1);
  for (const c of rows) { const l = letterOf(c.slug); (letters.get(l) ?? letters.set(l, []).get(l)!).push(c); more(names, c.name.toLowerCase()); more(symbols, c.symbol.toLowerCase()); }
  return (cache = { rows, by: new Map(rows.map((c) => [c.slug, c])), twins, names, symbols, letters });
}
export const letterOf = (slug: string): string => (/^[a-z]/.test(slug) ? slug[0]! : '0');
export const LETTERS = [...'abcdefghijklmnopqrstuvwxyz', '0'];
export const coinBySlug = (s: string): Coin | null => (/^[a-z0-9]+(-[a-z0-9]+)*$/.test(s) && s.length <= 60 ? index().by.get(s) ?? null : null);
/** The slug a coin the list names twice is served under, or null when this is the served one. */
export const coinTwin = (slug: string): string | null => index().twins.get(slug) ?? null;
/** Every coin that has pages, in the order of the list. */
export const allCoins = (): readonly Coin[] => index().rows;
/** The same coins, those with a network of their own first, then those on the most networks: the order of the sitemap files. */
let reach: Coin[] | null = null;
export const coinsByReach = (): readonly Coin[] => (reach ??= [...index().rows].sort((a, b) => Number(ownNetwork(b)) - Number(ownNetwork(a)) || b.networks.length - a.networks.length || (a.slug < b.slug ? -1 : 1)));
export const coinsByLetter = (l: string): readonly Coin[] => index().letters.get(l) ?? [];
export const coinCount = (): number => index().rows.length;

// ---- grammar -------------------------------------------------------------------------------------------------------
export interface CMods { reason: string | null; feature: string | null; place: string | null }
/** The segments after the coin: [reason [feature]] [in place]. Null for a wrong order, an unknown slug or a feature with no reason. */
export function parseCrypto(rest: readonly string[]): CMods | null {
  const m: CMods = { reason: null, feature: null, place: null }; let i = 0;
  if (rest[i] && rest[i] !== 'in') { if (!reasonBySlug(rest[i])) return null; m.reason = rest[i]!; i++; if (rest[i] && rest[i] !== 'in') { if (!featureBySlug(rest[i])) return null; m.feature = rest[i]!; i++; } }
  if (rest[i] === 'in') { if (!rest[i + 1]) return null; m.place = rest[i + 1]!; i += 2; }
  return i === rest.length ? m : null;
}
export const cryptoPath = (coin: string, m: CMods): string => `/crypto/${coin}${m.reason ? `/${m.reason}` : ''}${m.feature ? `/${m.feature}` : ''}${m.place ? `/in/${m.place}` : ''}`;

// ---- counts ------------------------------------------------------------------------------------------------------------
/** Every page of one coin with no place, as the choices it makes: its hub, every reason, every reason with every feature. */
const CHOICES: ReadonlyArray<Pick<CMods, 'reason' | 'feature'>> = [{ reason: null, feature: null }, ...REASONS.flatMap((r) => [null, ...FEATURES].map((f) => ({ reason: r.slug, feature: f?.slug ?? null })))];
export const PER_COIN = CHOICES.length;
/** The j-th page of a coin, in a place or in none. */
export const coinPageAt = (coin: string, j: number, place: string | null = null): string => cryptoPath(coin, { ...CHOICES[j]!, place });

// ---- titles ----------------------------------------------------------------------------------------------------------
type M = { reason: Reason | null; feature: Feature | null };
/** What a title may call a coin, the fullest first. Two coins of one name carry their symbol; a symbol stands alone only when one coin has
 *  it; a very long name keeps its first words and its symbol, unless another coin would read the same. */
const short = (c: Coin): string => `${c.name.slice(0, 15).replace(/\s+\S*$/, '')} (${c.symbol})`;
let shorts: Map<string, number> | null = null;
function coinNames(c: Coin): string[] {
  const x = index(), s = c.symbol.toLowerCase(), full = x.names.get(c.name.toLowerCase())! > 1 ? `${c.name} (${c.symbol})` : c.name;
  shorts ??= index().rows.reduce((m, o) => m.set(short(o), (m.get(short(o)) ?? 0) + 1), new Map<string, number>());
  return [full, ...(x.symbols.get(s) === 1 && !x.names.has(s) ? [c.symbol] : full.length > 20 && c.symbol.length <= 10 && shorts.get(short(c)) === 1 ? [short(c)] : [])];
}
/** The search title of a coin page, 20 to 60 characters, its own for each address: the coin, the reason, the feature and the place. */
export function cryptoTitle(c: Coin, m: M, place: PlaceCtx | null): string {
  const r = m.reason?.short, f = m.feature?.short, names = coinNames(c);
  const say = (n: string): string[] => (!r ? [`Spend ${n} With a Crypto Card`, `Spend ${n} by Card`] : f ? [`${n} Card for ${r}: ${f}`] : [`${n} Card for ${r}`]);
  const tight = names.map((n) => (!r ? `${n} Card` : `${n}: ${r}${f ? `, ${f}` : ''}`));
  return placeTitle([...names.flatMap(say), ...tight], place?.names ?? null, ' | PiggyBank');
}
export const cryptoH1 = (c: Coin, m: M, place: PlaceCtx | null): string => {
  const tail = place ? ` in ${place.label}` : '';
  if (!m.reason) return `Spending ${c.name} (${c.symbol}) with a crypto card${tail}`;
  return `${m.reason.title} with ${c.name} (${c.symbol})${m.feature ? `, with ${m.feature.with}` : ''}${tail}`;
};
/** The search description, 70 to 160 characters. The first form that fits, so the coin, the reason, the feature and the place are never cut off. */
export function cryptoDescription(c: Coin, m: M, place: PlaceCtx | null): string {
  const tail = place ? ` in ${place.names[0]}` : '', r = m.reason, f = m.feature, w = f ? `, with ${f.with}` : '';
  const forms = !r ? [`How to plan a PiggyBank card top-up if you hold ${c.name} (${c.symbol})${tail}: what to check, the steps, and where the sourced coin and fee pages are.`, `How to plan a PiggyBank card top-up if you hold ${c.name} (${c.symbol})${tail}.`]
    : [...[`${c.name} (${c.symbol})`, c.name].flatMap((n) => [2, 1, 0].map((k) => `${r.title} with ${n}${tail}${w}${k ? `: ${r.steps.slice(0, k).join(' and ')}` : ''}.`)), `${r.title} with ${c.name}${tail}${f ? `: ${f.short}` : ''}.`];
  const t = forms.find((x) => x.length <= 158) ?? `${forms.at(-1)!.slice(0, 157).replace(/\s+\S*$/, '')}.`;
  return t.length >= 70 ? t : `${t} PiggyBank is offered worldwide and states no fee or limit that is not sourced.`.slice(0, 158);
}

// ---- text ------------------------------------------------------------------------------------------------------------
const hash = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const pick = <T>(key: string, slot: string, xs: readonly T[]): T => xs[hash(`${key}|${slot}`) % xs.length]!;
const list = (xs: readonly string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const low = (s: string) => s.charAt(0).toLowerCase() + s.slice(1);
export interface CPage { blocks: Block[]; faq: Qa[] }
/** The live answer to "can I top up with this coin?", from the open routes of the funding table (coinAnswer in features/seo/answer.ts). */
export interface Answer { yes: boolean; head: string; text: string; routes: string[] }
export function cryptoText(c: Coin, r: Reason | null, f: Feature | null, place: PlaceCtx | null, ans: Answer | null = null): CPage {
  const key = `${c.slug}|${r?.slug ?? ''}|${f?.slug ?? ''}|${place?.slug ?? ''}`, hub = `${c.slug}|`, N = c.name, nets = c.networks;
  const netSentence = nets.length ? pick(hub, 'net', [`${N} (${c.symbol}) is listed in the open token lists on ${list(nets)}.`, `The open token lists name ${list(nets)} as ${nets.length > 1 ? 'networks' : 'the network'} for ${N}, with the symbol ${c.symbol}.`, `${N}, symbol ${c.symbol}, appears on ${list(nets)} in the open token lists we read.`]) : `In wallets and exchanges ${N} goes by the symbol ${c.symbol}.`;
  const blocks: Block[] = [];
  const lead = ans ? [ans.text] : [];
  if (!r) {
    blocks.push({ id: 'intro', heading: '', paragraphs: [...lead, ...(ans ? [] : [
      pick(key, 'i1', [`If you hold ${N}, the question is how to turn it into money you can spend, and how to plan that. This page covers what to check before a top-up.`, `A person who holds ${N} and wants a card has two questions: can this coin top up the card, and what does it cost.`, `Holding ${N} and wanting to spend it with a card is a common plan. Here is how to approach it.`])]),
      netSentence] });
    blocks.push({ id: 'what', heading: `What people use ${N} for`, paragraphs: [pick(key, 'w', [`People come to a card for different reasons, such as travel, subscriptions or a monthly budget. Each reason below has its own page for ${N}, with the steps to plan it.`, `Pick the reason closest to yours. Each page shows how to plan a top-up for that reason when you hold ${N}.`, `The links below take you to one page per reason, written for a person who holds ${N}.`])] });
    blocks.push({ id: 'where', heading: 'Before you send', paragraphs: [`The bot shows a quote first: what you send, the fee and what lands on the card. Then it shows an address for one coin on one network. Match both in your wallet, compare the first and last characters of the address, and send a small amount first if the route is new to you. A transfer on another network does not arrive.`] });
  } else {
    const S = low(r.title);
    blocks.push({ id: 'intro', heading: '', paragraphs: [
      pick(key, 'i1', [`${cap(S)} is what this page covers for someone who holds ${N} (${c.symbol}). ${r.situation}`, `For a person who holds ${N}, ${S} starts from one question. ${r.situation}`, `${r.situation} That is where ${S} begins when the coin you hold is ${N}.`]),
      ...lead, netSentence] });
    blocks.push({ id: 'steps', heading: `How to plan ${S} with ${N}`, paragraphs: [
      `${pick(key, 'st', ['The plan has these parts', 'The steps are', 'Plan these parts'])}: ${list(r.steps)}.`,
      pick(key, 'st2', [`The bot shows the fee and the amount that lands on the card before you send any ${N}.`, `You see the whole quote in the bot first: what leaves your wallet, the fee, and what reaches the card.`, `Ask the bot for a quote before you move any ${N}, so you know what reaches the card.`]),
      pick(key, 'st3', [`Set the same network in your wallet as in the quote, and compare the first and last characters of the address before you send.`, `Before you send, check two things: the network in your wallet is the one on the quote, and the address starts and ends the same.`, `A transfer on another network does not arrive, so match the network first, then the ends of the address.`])] });
  }
  if (f && r) blocks.push({ id: 'feature', heading: f.title, paragraphs: [f.what, pick(key, 'fh', [`For ${low(r.title)}: ${low(f.help)}`, `${f.help} That applies to ${low(r.title)} as to any other plan.`, `Applied to ${low(r.title)}: ${low(f.help)}`])] });
  blocks.push({ id: 'merchant', heading: 'At the shop', paragraphs: [pick(key, 'mer', [
    `Which cards a shop takes is up to the shop and its payment provider. Its payment page says so before you pay.`,
    `A shop decides which cards it takes. Look at its payment page first, above all for a large or urgent payment.`,
    `The shop's own payment page is the place to check which cards it takes, before you count on one.`])] });
  if (place) {
    const pop = place.population !== null && place.population > 0 ? place.population.toLocaleString('en-CA') : null;
    blocks.push({ id: 'place', heading: `In ${place.name}`, paragraphs: [
      pick(key, 'online', place.kind === 'country'
        ? [`PiggyBank is offered worldwide, and that includes ${place.label}${place.except ? `, except ${place.except}` : ''}. Ask in the Telegram bot, where our team answers, about anything that depends on your situation.`, `The card is offered worldwide, ${place.label} included${place.except ? `, except ${place.except}` : ''}. For questions about your own case, ask in the Telegram bot.`]
        : [`PiggyBank is offered worldwide. The same fee, limits and coins apply in ${place.label} as anywhere else. Ask in the Telegram bot, where our team answers.`, `The card is offered worldwide, and the fee, limits and coins on it are the same in ${place.label} as anywhere else. Ask in the Telegram bot.`]),
      ...(pop ? [pick(key, 'pop', [`${place.name} has a population of ${pop} (GeoNames).`, `GeoNames lists ${place.name} with a population of ${pop}.`])] : []),
      `This page makes no statement about the rules, taxes or reporting duties that apply to crypto or to cards where you live. Those depend on your situation, so ask a qualified adviser.`] });
  }
  blocks.push({ id: 'next', heading: 'Next step', paragraphs: [pick(key, 'next', [`Open the Telegram bot to ask about the card. Our team answers questions about your own case.`, `The bot is the place to start: ask about the card and what applies to you, and our team answers.`, `To begin, message the PiggyBank Telegram bot. Questions about your case are answered by our team.`])] });
  const faq: Qa[] = [];
  faq.push({ question: `Can I top up the card with ${N}?`, answer: ans ? ans.text : `The coins and networks page lists every coin that tops up the card. Check it before you move any ${N}.` });
  if (r) faq.push({ question: `How do I plan ${low(r.title)} with ${N}?`, answer: `${cap(list(r.steps))}.` });
  if (f) faq.push({ question: `What does ${low(f.title)} mean for ${N} holders?`, answer: f.what });
  if (place) faq.push({ question: `Is the card available in ${place.name}?`, answer: `PiggyBank is offered worldwide${place.except ? `, except ${place.except}` : ''}. Rules about crypto and cards differ from place to place and by your own case, so ask in the bot, and a qualified adviser for the rules where you live.` });
  return { blocks, faq };
}
/** The last check before a page is served: a sentence with banned wording is never shown. */
export const safeBlocks = (bl: readonly Block[]): Block[] => bl.map((b) => ({ ...b, paragraphs: b.paragraphs.filter((p) => !FORBIDDEN.test(p)) })).filter((b) => b.paragraphs.length);
/** The coins people hold most, first in every list of coins. */
export const MAJOR: readonly string[] = ['bitcoin', 'ethereum', 'tether', 'usd-coin', 'solana', 'binancecoin', 'ripple', 'dogecoin', 'tron', 'litecoin', 'the-open-network', 'dai'];
/** Coins whose symbol or name is, starts with or holds the words typed, the well-known ones first. */
export function findCoins(q: string, n = 8): Coin[] {
  const w = q.trim().toLowerCase(); if (!w) return [];
  const score = (c: Coin): number => { const s = c.symbol.toLowerCase(), m = c.name.toLowerCase(), base = m === w || s === w ? 100 : m.startsWith(w) || s.startsWith(w) ? 50 : m.includes(w) ? 20 : 0; return base && base + (MAJOR.includes(c.slug) ? 40 : 0); };
  return index().rows.map((c) => [score(c), c] as const).filter(([s]) => s > 0).sort((a, b) => b[0] - a[0] || a[1].name.length - b[1].name.length || (a[1].slug < b[1].slug ? -1 : 1)).slice(0, n).map(([, c]) => c);
}
/** The coin finder's answer, for the website and the app: names, symbols and pages. */
export const coinHits = (q: string | null) => findCoins((q ?? '').slice(0, 40)).map((c) => ({ name: c.name, symbol: c.symbol, path: `/crypto/${c.slug}` }));
