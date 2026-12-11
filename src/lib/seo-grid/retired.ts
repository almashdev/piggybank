import { retiredPlaces } from '@almash/kit/src/seo/removed-pages.ts';
import { inGrid, worldRows } from './places.ts';

// REQ-071 + the removed-page rule (kit removed-pages, platform REQ-101): PiggyBank serves every country, the Canadian provinces, every
// Canadian city and the Canadian neighbourhoods with a census population (inGrid). Any other place, in a place hub or in a coin, spend,
// compare or alternatives address, answers one permanent redirect to its nearest served place.
let retired: ((slug: string) => string | null) | null = null;
export const retiredSlug = (slug: string): string | null => (retired ??= retiredPlaces(worldRows(), (p) => inGrid(p), 'canada'))(slug);
