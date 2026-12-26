import { retiredPlaces } from '@almash/kit/src/seo/removed-pages.ts';
import { coinBySlug, coinTwin, cryptoPath, parseCrypto } from './crypto.ts';
import { inGrid, placeTwin, worldRows } from './places.ts';

// REQ-071 + the removed-page rule (kit removed-pages, platform REQ-101): PiggyBank serves every country, the Canadian provinces, every
// Canadian city and the Canadian neighbourhoods with a census population (inGrid). Any other place, in a place hub or in a coin, spend,
// compare or alternatives address, answers one permanent redirect to its nearest served place. A town or a coin the lists name twice goes
// to the entry that is served.
let near: ((slug: string) => string | null) | null = null;
export function retiredSlug(slug: string): string | null {
  const one = placeTwin(slug) ?? slug;
  return (near ??= retiredPlaces(worldRows(), inGrid, 'canada'))(one) ?? (one === slug ? null : one);
}
/** Where a coin address that is not served goes: the entry of a coin the list names twice, and the nearest served place. */
export function coinMoved(slug: string, rest: readonly string[]): string | null {
  const m = parseCrypto(rest), coin = coinTwin(slug) ?? slug; if (!m || !coinBySlug(coin)) return null;
  const place = m.place && (retiredSlug(m.place) ?? m.place);
  return coin === slug && place === m.place ? null : cryptoPath(coin, { ...m, place });
}
