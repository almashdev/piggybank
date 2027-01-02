import type { VizSection } from '@almash/kit/seo-viz';
import { MAJOR, coinBySlug, cryptoPath } from '../../lib/seo-grid/crypto.ts';
import { modPath } from '../../lib/seo-grid/grid.ts';
import { pct, usd, type SiteData } from '../site/figures.ts';
import { shipsTo } from '../site/faq.ts';

// Figures the brand already holds (the funding table, the fee, the posting list), shown on the search pages that are about them.
// The site and the phone app read the same two builders. A missing figure leaves its section out.

/** The open top-up routes of one or two coins, narrowed to one or two networks when given. Null when none is open. */
export function routesSection(d: SiteData | null, symbols: readonly string[], networks?: readonly string[]): VizSection | null {
  const rows = (d?.assets ?? []).filter((a) => symbols.includes(a.symbol) && (!networks || networks.includes(a.network.toLowerCase())));
  if (!d || !rows.length) return null;
  return { id: 'routes', heading: 'Top-up routes', icon: 'clock', paras: [`The fee is ${pct(d.fee_bps)} when you top up. The bot shows the address for the coin and network you pick.`],
    table: { head: ['Coin and network', 'Smallest top-up', 'Usual time', 'Confirmations'], rows: rows.map((a) => [`${a.symbol} on ${a.label}`, `${a.min} ${a.symbol}`, a.eta, String(a.confirmations)]) } };
}

// a card has two pages under one name in the list, so each link says which one it is
const compareLabel = (h: { path: string; label: string }) => (h.path.startsWith('/alternatives/') ? `Alternatives to ${h.label}` : h.path.endsWith('-vs-piggybank') ? `${h.label} and PiggyBank` : h.label);

export interface PlaceBases { spend: ReadonlyArray<{ path: string; label: string }>; compare: ReadonlyArray<{ path: string; label: string }> }
/** The board of a place page: what the card costs there, then a link to every page built for that place. `country` is the two-letter code. */
export function placeSections(d: SiteData | null, bases: PlaceBases, place: { slug: string; name: string; country: string }): VizSection[] {
  const here = (path: string) => `${path}${modPath({ cat: null, use: null, place: place.slug })}`;
  const out: VizSection[] = [];
  if (d) {
    const posted = d.physical_countries.split(',').map((c) => c.trim()).includes(place.country), name = shipsTo(place.country)[0], country = name && (/^(United|Netherlands|Philippines|Bahamas|Dominican|Central African)\b/.test(name) ? `the ${name}` : name);
    const first = d.physical_first_usd ? usd(d.physical_first_usd * 100) : 'free';
    out.push({ id: 'card', heading: `The card and ${place.name}`, icon: 'dollar', paras: [
      `Topping up costs ${pct(d.fee_bps)}. Paying with the card costs $0.`,
      ...(country ? [posted ? `We post the physical card to ${country}. The first one is ${first}, and a replacement is ${usd(d.physical_usd * 100)}.` : `The physical card is not posted to ${country} today. A virtual card needs no post.`] : [])],
    links: [{ href: '/virtual-crypto-card', label: 'The virtual card' }, { href: '/physical-card', label: 'The physical card' }, { href: '/fees', label: 'Fees and limits' }] });
  }
  if (bases.spend.length) out.push({ id: 'coins', heading: 'Coins and networks', icon: 'coin', paras: [], links: bases.spend.map((h) => ({ href: here(h.path), label: `${h.label} in ${place.name}` })) });
  out.push({ id: 'majors', heading: 'The coins most people hold', icon: 'coin', paras: [],
    links: [...MAJOR.map(coinBySlug).filter((c) => !!c).map((c) => ({ href: cryptoPath(c.slug, { reason: null, feature: null, place: place.slug }), label: `${c.name} in ${place.name}` })), { href: '/crypto', label: 'Every other coin' }] });
  if (bases.compare.length) out.push({ id: 'compare', heading: 'Compare', icon: 'gauge', paras: [], links: bases.compare.map((h) => ({ href: here(h.path), label: `${compareLabel(h)} in ${place.name}` })) });
  return out;
}
