import { USES, type Category, type UseCase } from './dims.ts';
import { placeTitle } from '@almash/kit/src/seo/place-titles.ts';
import type { PlaceCtx } from './places.ts';

// The writing of the grid pages (REQ-071). A variant page keeps everything its base page says and adds sections for its merchant
// category, its use case and its place. The added text explains how to plan a top-up for that kind of spending. It never says that a
// card is accepted at a merchant or in a place, never states a rule about identity checks, legality, tax or anonymity, and never states
// a fee or limit: those come from sourced fact rows on the base page. The card is offered worldwide (owner statement, 2026-12-05); a place page says that and nothing more specific.
export interface Ctx { cat: Category | null; use: UseCase | null; place: PlaceCtx | null }
export interface Subject { phrase: string; short: string }
export interface Block { heading: string; paragraphs: string[] }
export interface Qa { question: string; answer: string }
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
/** Lower case for the middle of a sentence; "ATM withdrawals" keeps its capitals. */
const lc = (s: string) => (/^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));
const hash = (s: string): number => { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return h >>> 0; };
const pick = <T>(key: string, slot: string, xs: readonly T[]): T => xs[hash(`${key}|${slot}`) % xs.length]!;
const list = (xs: readonly string[]) => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);

/** Wording a generated page may never carry (the same list as the base builder). */
export const FORBIDDEN = /\b(legal in|no id (required|needed)|no kyc|guarantee[ds]?|anonymous|untraceable|tax[- ]free|risk[- ]free)\b/i;

const AFTER = ' | PiggyBank';
/** A category or a use in as few letters as still tell it from the others: "marketplaces", "shopping". */
const tightName = (x: { slug: string }): string => { const t = x.slug.replace(/^(online|public|daily)-/, '').replaceAll('-', ' '); return t === 'atm' ? 'ATM' : t; };
/** The title of a variant, 20 to 60 characters, its own for each address: the subject, the kind of spending, the use and the place. */
export function variantTitle(s: Pick<Subject, 'short'> & { title: string }, c: Ctx): string {
  const said = `${c.cat ? ` for ${lc(c.cat.name)}` : ''}${c.use ? `${c.cat ? ', ' : ' for '}${lc(c.use.name)}` : ''}`, full = [c.cat, c.use].filter((x) => !!x).map((x) => x!.name).join(', ');
  const tight = [c.cat, c.use].filter((x) => !!x).map((x) => tightName(x!)).join(', '), first = s.short.replace(/ (One|Smart Chain)$/, '');
  return placeTitle([`${s.title}${said}`, ...(full ? [`${s.short}: ${full}`, `${s.short}: ${tight}`, `${first}: ${tight}`] : [`${s.short} by card`, `${first} card`])], c.place?.names ?? null, AFTER);
}
export const variantH1 = (base: string, c: Ctx): string => `${base}${c.cat ? ` to pay for ${lc(c.cat.phrase)}` : ''}${c.use ? `${c.cat ? ', for ' : ' for '}${lc(c.use.phrase)}` : ''}${c.place ? ` in ${c.place.label}` : ''}`;

export function gridBlocks(sub: Subject, path: string, c: Ctx): Block[] {
  const key = `${path}|${c.cat?.slug ?? ''}|${c.use?.slug ?? ''}|${c.place?.slug ?? ''}`, out: Block[] = [];
  if (c.cat) out.push({ heading: `Paying for ${c.cat.phrase}`, paragraphs: [
    pick(key, 'cat', [`This page is about ${sub.phrase} when the spending is ${c.cat.phrase}. It describes how to plan the top-up, not which merchants take the card.`, `Planning a top-up for ${c.cat.phrase}? The steps below start from ${sub.phrase}.`, `For ${c.cat.phrase}, the question is how much to top up and when. These notes start from ${sub.phrase}.`]),
    c.cat.check,
    `Which cards a shop takes is up to the shop and its payment provider. Its payment page says so before you pay.`] });
  if (c.use) out.push({ heading: `${c.use.name} with the card`, paragraphs: [
    pick(key, 'use', [`For ${c.use.phrase}, the planning below applies to ${sub.phrase}.`, `${cap(c.use.phrase)} is one of the common reasons to top up. Here is how to plan it for ${sub.phrase}.`, `If you plan to use the card for ${c.use.phrase}, these points apply to ${sub.phrase}.`]),
    `${list(c.use.plan.map((t) => t.replace(/\.$/, '')))}.`] });
  if (c.place) out.push({ heading: `In ${c.place.name}`, paragraphs: [
    pick(key, 'soon', c.place.kind === 'country'
      ? [`PiggyBank is offered worldwide, and that includes ${c.place.label}${c.place.except ? `, except ${c.place.except}` : ''}. Ask in the Telegram bot, where our team answers, about anything that depends on your situation.`,
        `The PiggyBank card is offered worldwide, ${c.place.label} included${c.place.except ? `, except ${c.place.except}` : ''}. For questions about your own case, ask in the Telegram bot, where our team answers.`]
      : [`PiggyBank is offered worldwide. The same fee, limits and coins apply in ${c.place.label} as anywhere else. Ask in the Telegram bot, where our team answers.`,
        `The card is offered worldwide, and the fee, limits and coins on it are the same in ${c.place.label} as anywhere else. Ask in the Telegram bot, where our team answers.`]),
    ...(c.place.population ? [pick(key, 'pop', [`${c.place.name} has a population of ${c.place.population.toLocaleString('en-CA')} (GeoNames).`, `GeoNames lists a population of ${c.place.population.toLocaleString('en-CA')} for ${c.place.name}.`])] : []),
    `This page makes no statement about the rules, taxes or reporting duties that apply to crypto or to cards where you live. Those depend on your situation, so ask a qualified adviser.`] });
  return out;
}
export function gridFaq(sub: Subject, c: Ctx): Qa[] {
  const out: Qa[] = [];
  if (c.cat) out.push({ question: `Can I use the card for ${c.cat.phrase}?`, answer: `Pay with it where the shop's payment page takes cards. This page has notes on how much to top up for ${c.cat.phrase}, and when.` });
  if (c.use) out.push({ question: `How should I plan ${c.use.phrase} with the card?`, answer: `${c.use.plan[0]}` });
  if (c.place) out.push({ question: `Is the card available in ${c.place.name}?`, answer: `PiggyBank is offered worldwide${c.place.except ? `, except ${c.place.except}` : ''}. Rules about crypto and cards differ from place to place and by your own case, so ask in the bot, and a qualified adviser for the rules where you live.` });
  void sub;
  return out;
}
export const unsafe = (blocks: readonly Block[], faq: readonly Qa[]): boolean => FORBIDDEN.test([...blocks.flatMap((b) => [b.heading, ...b.paragraphs]), ...faq.flatMap((q) => [q.question, q.answer])].join(' '));
export { USES };

// ---- comparisons of two coins or two networks, from the sourced facts of their base pages ---------------------------------
export interface FactRow { label: string; value: string; source: string; as_of: string }
export interface Side { name: string; facts: FactRow[]; extra: string[] }
export interface Compared { h1: string; title: string; description: string; head: [string, string]; rows: Array<[string, string, string]>; blocks: Block[]; faq: Qa[] }
const cell = (f: FactRow | undefined) => (f ? `${f.value} (${f.source}, ${f.as_of.slice(0, 10)})` : 'not on file');
export function compareText(kind: 'coins' | 'networks', a: Side, b: Side, c: { use: UseCase | null; place: PlaceCtx | null }, through: string): Compared {
  const labels = [...new Set([...a.facts.map((f) => f.label), ...b.facts.map((f) => f.label)])].sort();
  const rows: Array<[string, string, string]> = labels.map((l) => [l, cell(a.facts.find((f) => f.label === l)), cell(b.facts.find((f) => f.label === l))]);
  rows.push([kind === 'coins' ? 'Networks the card takes it on' : 'Coin', a.extra.length ? list(a.extra) : 'not on file', b.extra.length ? list(b.extra) : 'not on file']);
  const tail = `${c.use ? ` for ${lc(c.use.phrase)}` : ''}${c.place ? ` in ${c.place.label}` : ''}`;
  const key = `${kind}|${a.name}|${b.name}|${c.use?.slug ?? ''}|${c.place?.slug ?? ''}`;
  const h1 = kind === 'coins' ? `${a.name} or ${b.name} to top up the card${tail}` : `${through} on ${a.name} or ${b.name}${tail}`;
  const t0 = kind === 'coins' ? `${a.name} vs ${b.name}: top up the card` : `${through}: ${a.name} vs ${b.name}`;
  const pair = kind === 'coins' ? `${a.name} vs ${b.name}` : `${through}: ${a.name} vs ${b.name}`;
  const title = placeTitle(c.use ? [`${t0} for ${lc(c.use.name)}`, `${pair} for ${lc(c.use.name)}`, `${pair}, ${tightName(c.use)}`] : [t0, pair], c.place?.names ?? null, AFTER);
  const blocks: Block[] = [
    { heading: '', paragraphs: [pick(key, 'i', [`This page sets ${a.name} and ${b.name} side by side${kind === 'networks' ? ` for ${through}` : ''}${tail}, using only the figures we have on file, each with its source and date.`, `${a.name} or ${b.name}${tail}? The table shows what we hold for each, with where each figure comes from. A figure that is not on file says so.`])] },
    { heading: 'What to weigh', paragraphs: [kind === 'coins'
      ? `Look at which networks each coin can arrive on, what your wallet charges to send it, and how long the transfer takes to confirm. The right choice depends on what you already hold and which wallet you use, not on a ranking.`
      : `The network decides the fee your wallet charges and how long the transfer waits for confirmation. Send only on the network the bot shows for your address, because a transfer on another network does not arrive.`,
      `We make no statement about which is cheaper or faster beyond the sourced figures in the table, and fees change with how busy a network is.`] }];
  return { h1, title, description: `${a.name} and ${b.name} side by side${kind === 'networks' ? ` for ${through}` : ''}${tail}: the fees, limits and steps we hold for each, with their sources and dates.`.slice(0, 158), head: [a.name, b.name], rows, blocks,
    faq: [{ question: `Which should I choose, ${a.name} or ${b.name}?`, answer: `It depends on what you hold and which wallet you use. Compare the sourced figures in the table, and ask in the bot if you are unsure.` }] };
}
