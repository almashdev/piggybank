import { crossed, type PagePart } from '@almash/kit/src/seo/page-files.ts';
import { PER_COIN, coinPageAt, coinsByReach } from './crypto.ts';
import { SPEND_VARIANTS, USE_VARIANTS } from './grid.ts';
import { gridPlaces } from './places.ts';

// Every page of the grids as sitemap files worked out from their number (kit seo/page-files, REQ-112). Nothing is stored; the limits are
// the pages' own (gridPlaces, coinsByReach), so an address in a file always answers. The strongest files come first: the pages with no
// place, then every page in every place, the largest place first. A place where the card is not offered is in no file.
/** The parts in the order of their strength. The walk that tells Bing of every page (offer.ts) keeps its place by these names. */
export const PART_NAMES = ['crypto', 'places', 'spend', 'compare', 'spend-near', 'compare-near', 'crypto-near'] as const;
export interface Bases { spend: readonly string[]; compare: readonly string[] }
/** The base pages themselves are in /sitemaps/pages.xml with the day they changed; these are the pages built on them. */
export function gridParts(b: Bases, restricted: ReadonlySet<string>): PagePart[] {
  const coins = coinsByReach().map((c) => c.slug), at = gridPlaces(restricted).map((p) => p.slug);
  const coin = (i: number, place: string | null) => coinPageAt(coins[Math.floor(i / PER_COIN)]!, i % PER_COIN, place);
  const plain = (name: string, bases: readonly string[], v: readonly string[]): PagePart => crossed(name, { count: bases.length }, { count: v.length - 1 }, (r, c) => `${bases[r]}${v[c + 1]}`);
  const placed = (name: string, bases: readonly string[], v: readonly string[]): PagePart =>
    crossed(name, { count: at.length }, { count: bases.length * v.length }, (p, i) => `${bases[Math.floor(i / v.length)]}${v[i % v.length]}/in/${at[p]}`);
  const parts: PagePart[] = [
    { name: 'crypto', count: coins.length * PER_COIN, url: (i) => coin(i, null) },
    { name: 'places', count: at.length, url: (i) => `/in/${at[i]}` },
    plain('spend', b.spend, SPEND_VARIANTS), plain('compare', b.compare, USE_VARIANTS),
    placed('spend-near', b.spend, SPEND_VARIANTS), placed('compare-near', b.compare, USE_VARIANTS),
    crossed('crypto-near', { count: at.length }, { count: coins.length * PER_COIN }, (p, i) => coin(i, at[p]!))
  ];
  return parts.filter((p) => p.count > 0);
}
