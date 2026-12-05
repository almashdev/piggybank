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
/** The comparison bases the pages that pass the gate support: both sides must pass. */
export function compareBases(coins: readonly string[], pairs: ReadonlyArray<{ coin: string; network: string }>): string[] {
  const cs = [...coins].sort(), out: string[] = [];
  for (let i = 0; i < cs.length; i++) for (let j = i + 1; j < cs.length; j++) out.push(`/compare/coins/${cs[i]}-vs-${cs[j]}`);
  const by = new Map<string, string[]>(); for (const p of pairs) (by.get(p.coin) ?? by.set(p.coin, []).get(p.coin)!).push(p.network);
  for (const [coin, nets] of [...by].sort((x, y) => (x[0] < y[0] ? -1 : 1))) { const ns = nets.sort(); for (let i = 0; i < ns.length; i++) for (let j = i + 1; j < ns.length; j++) out.push(`/compare/networks/${coin}/${ns[i]}-vs-${ns[j]}`); }
  return out;
}

// ---- sitemap addresses and the addressable count ----------------------------------------------------------------
export const FILE_SIZE = 50_000;
export interface Scope { cats: readonly string[]; places: readonly string[] }
const combos = (cats: readonly string[]) => { const out: Mods[] = []; for (const c of [null, ...cats]) for (const u of [null, ...USES.map((x) => x.slug)]) out.push({ cat: c, use: u, place: null }); return out; };
/** How many indexed addresses one base page has: its variants with no place, then every variant in every reviewed place. */
export const perBase = (s: Scope, withCats: boolean): number => { const c = combos(withCats ? s.cats : []).length; return (c - 1) + c * s.places.length; };
/** The k-th indexed variant of a base: the path to append to it. */
export function variantAt(k: number, s: Scope, withCats: boolean): string {
  const c = combos(withCats ? s.cats : []);
  if (k < c.length - 1) return modPath(c[k + 1]!);
  const j = k - (c.length - 1);
  return modPath({ ...c[j % c.length]!, place: s.places[Math.floor(j / c.length)]! });
}
export interface Family { name: string; bases: string[]; cats: boolean }
export const familyTotal = (f: Family, s: Scope): number => f.bases.length * perBase(s, f.cats);
export const familyFiles = (f: Family, s: Scope): number => Math.ceil(familyTotal(f, s) / FILE_SIZE);
export function familyUrl(f: Family, i: number, s: Scope): string {
  const per = perBase(s, f.cats);
  return `${f.bases[Math.floor(i / per)]}${variantAt(i % per, s, f.cats)}`;
}
/** Everything the grammar can serve (indexed or not): spend bases x category and use variants, comparison bases x use variants, each in no place or any place. */
export function addressable(o: { spend: number; compare: number; places: number }): number {
  const sp = (1 + CATEGORIES.length) * (1 + USES.length), cp = 1 + USES.length;
  return (o.spend * sp + o.compare * cp) * (1 + o.places);
}
