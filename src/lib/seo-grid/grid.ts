import { CATEGORIES, USES, catBySlug, usageBySlug } from './dims.ts';

// The address grammar of the grid (REQ-071), pure so a unit test covers it:
//   /spend/<coin>[/at/<category>][/for/<use case>][/in/<place>]
//   /spend/<coin>/<network>[...same]     /compare/<card>-vs-piggybank[...]     /alternatives/<card>[...]
// Comparisons of coins and networks: /compare/coins/<a>-vs-<b>, /compare/networks/<coin>/<a>-vs-<b>, each with a use case and place.
// A page is built from the base page and the tables when it is asked for, so the count is arithmetic.
export interface Mods { cat: string | null; use: string | null; place: string | null }
export const NO_MODS: Mods = { cat: null, use: null, place: null };
export const MOD_KEYS = ['at', 'for', 'in'] as const;

/** Reads the segments after a base page. Null when the order, a key or a category or use-case slug is wrong. The place slug is checked by the caller. */
export function parseMods(rest: readonly string[], o: { cats: boolean } = { cats: true }): Mods | null {
  const m: Mods = { cat: null, use: null, place: null }; let i = 0;
  if (o.cats && rest[i] === 'at') { if (!catBySlug(rest[i + 1])) return null; m.cat = rest[i + 1]!; i += 2; }
  if (rest[i] === 'for') { if (!usageBySlug(rest[i + 1])) return null; m.use = rest[i + 1]!; i += 2; }
  if (rest[i] === 'in') { if (!rest[i + 1]) return null; m.place = rest[i + 1]!; i += 2; }
  return i === rest.length ? m : null;
}
/** Only the spend pages have kinds of spending: a card page with /at/ in its address answers 404, so it must not link one. */
export const takesKinds = (family: string): boolean => family === 'spend_coin' || family === 'spend_pair';
export const modPath = (m: Mods): string => `${m.cat ? `/at/${m.cat}` : ''}${m.use ? `/for/${m.use}` : ''}${m.place ? `/in/${m.place}` : ''}`;

export type CompareKind = 'coins' | 'networks';
export interface CompareAddr { kind: CompareKind; a: string; b: string; coin: string | null; base: string; rest: string[] }
const SLUG = /^[a-z0-9][a-z0-9-]{0,38}[a-z0-9]$|^[a-z0-9]{2}$/;
const pair = (s: string | undefined): [string, string] | null => { const [a, b, ...x] = (s ?? '').split('-vs-'); return a && b && !x.length && SLUG.test(a) && SLUG.test(b) && a < b ? [a, b] : null; };
/** /compare/coins/<a>-vs-<b> and /compare/networks/<coin>/<a>-vs-<b>, pairs in one order only. */
export function parseCompare(segs: readonly string[]): CompareAddr | null {
  const [k, x, y, ...rest] = segs;
  if (k === 'coins') { const p = pair(x); return p ? { kind: k, a: p[0], b: p[1], coin: null, base: `/compare/coins/${x}`, rest: [y, ...rest].filter((v): v is string => !!v) } : null; }
  if (k === 'networks') { const p = pair(y); return p && x && SLUG.test(x) ? { kind: k, a: p[0], b: p[1], coin: x, base: `/compare/networks/${x}/${y}`, rest } : null; }
  return null;
}
/** The comparison pages of the coins and routes that are switched on: both sides must be pages. */
export function compareBases(coins: readonly string[], pairs: ReadonlyArray<{ coin: string; network: string }>): string[] {
  const cs = [...coins].sort(), out: string[] = [];
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) out.push(`/compare/coins/${cs[i]}-vs-${cs[j]}`);
  const by = new Map<string, string[]>(); for (const p of pairs) (by.get(p.coin) ?? by.set(p.coin, []).get(p.coin)!).push(p.network);
  for (const [coin, nets] of [...by].sort((x, y) => (x[0] < y[0] ? -1 : 1))) { const ns = nets.sort(); for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) out.push(`/compare/networks/${coin}/${ns[i]}-vs-${ns[j]}`); }
  return out;
}

// ---- the variants of a base page ----------------------------------------------------------------------------------------
const paths = (cats: ReadonlyArray<string | null>): string[] => cats.flatMap((cat) => [null, ...USES].map((u) => modPath({ cat, use: u?.slug ?? null, place: null })));
/** What a spend page and a comparison page can be extended with, the page itself first (''). */
export const SPEND_VARIANTS: readonly string[] = paths([null, ...CATEGORIES.map((c) => c.slug)]);
export const USE_VARIANTS: readonly string[] = paths([null]);
