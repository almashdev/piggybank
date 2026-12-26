import { join } from 'node:path';
import { onePerTown, placeNames } from '@almash/kit/src/seo/place-titles.ts';
import { loadWorldPlaces, type WorldPlace } from '@almash/kit/src/world-places/index.ts';

// The place dimension of the grid (REQ-071): every country, region, city and neighbourhood of the shared kit world-places set
// (GeoNames CC BY 4.0, OpenStreetMap ODbL), read once and held in memory. A page for a place is built when asked for. The card is
// offered worldwide (owner statement, dims.ts), and every page of a place is offered to search, except where the card is not offered.
export type { WorldPlace };
export interface PlaceCtx { slug: string; name: string; label: string; kind: WorldPlace['feature']; country: string; population: number | null; parent: { slug: string; name: string } | null; /** what a title may call the place, the fullest first */ names: string[]; /** the parts of it where the card is not offered, as a readable list */ except?: string }

const SLUG = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const dir = () => join(process.cwd(), 'node_modules', '@almash', 'kit', 'data', 'world-places');
interface Index { set: ReturnType<typeof loadWorldPlaces>; places: WorldPlace[]; twins: Map<string, string>; countryName: Map<string, string>; countryRow: Map<string, WorldPlace>; regionName: Map<string, WorldPlace>; grid: Map<string, WorldPlace[]>; children: Map<string, WorldPlace[]> }
let cache: Index | null = null;
const cell = (lat: number, lng: number) => `${Math.floor(lat * 2)},${Math.floor(lng * 2)}`;
function index(): Index {
  if (cache) return cache;
  const set = loadWorldPlaces(dir());
  // the place data names some towns twice: one page each, the second address redirects
  const { places, twins } = onePerTown(set.all()), all = places;
  const countryName = new Map<string, string>(); const countryRow = new Map<string, WorldPlace>(); const regionName = new Map<string, WorldPlace>();
  for (const r of all) { if (r.feature === 'country') { countryName.set(r.country, r.name); countryRow.set(r.country, r); } else if (r.feature === 'region') regionName.set(`${r.country}|${r.admin1}`, r); }
  const grid = new Map<string, WorldPlace[]>(); const children = new Map<string, WorldPlace[]>();
  for (const r of all) {
    if ((r.feature === 'city' || r.feature === 'neighbourhood') && r.lat !== null && r.lng !== null) { const k = cell(r.lat, r.lng); (grid.get(k) ?? grid.set(k, []).get(k)!).push(r); }
    const parent = r.feature === 'country' ? null : r.feature === 'region' ? countryRow.get(r.country)?.slug : regionName.get(`${r.country}|${r.admin1}`)?.slug;
    if (parent) (children.get(parent) ?? children.set(parent, []).get(parent)!).push(r);
  }
  return (cache = { set, places, twins, countryName, countryRow, regionName, grid, children });
}
/** REQ-071 (owner Dec 6 08:14: "I think 1 billion pages is too little. Let's keep it at 5 billion pages"): every grid serves every country,
 *  the Canadian provinces, every Canadian city and the Canadian neighbourhoods with a census population, largest first, 3,250 places in all.
 *  Every other place redirects to the nearest served one (retired.ts). */
export const GRID_PLACES = 3250;
const bySize = (a: WorldPlace, b: WorldPlace) => (b.population ?? 0) - (a.population ?? 0) || (a.slug < b.slug ? -1 : 1);
let gridSet: Set<string> | null = null;
function gridSlugs(): Set<string> {
  if (gridSet) return gridSet;
  const all = index().places;
  const top = all.filter((r) => r.feature === 'country' || (r.feature === 'region' && r.country === 'CA'));
  const cities = all.filter((r) => r.country === 'CA' && r.feature === 'city').sort(bySize);
  const hoods = all.filter((r) => r.country === 'CA' && r.feature === 'neighbourhood' && r.population !== null).sort(bySize);
  return (gridSet = new Set([...top, ...cities, ...hoods].slice(0, GRID_PLACES).map((r) => r.slug)));
}
export const inGrid = (r: WorldPlace): boolean => gridSlugs().has(r.slug);
export const placeBySlug = (slug: string): WorldPlace | null => { const r = SLUG.test(slug) && slug.length <= 120 ? index().set.bySlug(slug) ?? null : null; return r && inGrid(r) ? r : null; };
/** The slug a town listed twice is served under, or null when this is the served one. */
export const placeTwin = (slug: string): string | null => index().twins.get(slug) ?? null;
let sized: WorldPlace[] | null = null;
/** Every place that has pages, the largest first, without the ones where the card is not offered. */
export const gridPlaces = (restricted: ReadonlySet<string> = NONE): WorldPlace[] => { const all = (sized ??= index().places.filter(inGrid).sort(bySize)); return restricted.size ? all.filter((r) => !isRestricted(r, restricted)) : all; };
const NONE: ReadonlySet<string> = new Set();
// ---- places where the card is not offered (setting card_restricted_places, read by the caller) ----
/** Any row of the world set, served or not: a region outside the grid can still be one where the card is not offered. */
export const anyPlace = (slug: string): WorldPlace | null => (SLUG.test(slug) && slug.length <= 120 ? index().set.bySlug(slug) ?? null : null);
/** The place itself, its region or its country is on the list. */
export function isRestricted(r: WorldPlace, restricted: ReadonlySet<string>): boolean {
  const ix = index();
  return restricted.size > 0 && (restricted.has(r.slug) || restricted.has(ix.countryRow.get(r.country)?.slug ?? '') || (r.feature !== 'country' && restricted.has(ix.regionName.get(`${r.country}|${r.admin1}`)?.slug ?? '')));
}
export const isRestrictedSlug = (slug: string | null | undefined, restricted: ReadonlySet<string>): boolean => { const r = slug ? anyPlace(slug) : null; return !!r && isRestricted(r, restricted); };
/** The listed regions inside a country that is itself served: "Crimea, Donetsk and Luhansk" for Ukraine. */
export const restrictedInside = (r: WorldPlace, restricted: ReadonlySet<string>): string[] => (r.feature !== 'country' || !restricted.size ? [] : (index().children.get(r.slug) ?? []).filter((c) => restricted.has(c.slug)).map((c) => c.name.replace(/ City$/, '')).sort());
/** Every row of the world place set, for the removed-place lookup. */
export const worldRows = (): WorldPlace[] => index().set.all();
let titles: Map<string, string[]> | null = null;
export function placeCtx(p: WorldPlace, restricted: ReadonlySet<string> = NONE): PlaceCtx {
  const ix = index(); const tidy = (x: string) => x.trim().replace(/\s+/g, ' '); const country = tidy(ix.countryName.get(p.country) ?? p.country); const regionRow = ix.regionName.get(`${p.country}|${p.admin1}`); const region = regionRow ? { ...regionRow, name: tidy(regionRow.name) } : undefined; const base = tidy(p.name);
  // two places of one name in one region: the slug of the second ends in its GeoNames id, so its position tells them apart
  const name = /-\d{5,}$/.test(p.slug) && p.lat !== null && p.lng !== null ? `${base} (${p.lat.toFixed(2)}, ${p.lng.toFixed(2)})` : base;
  const parentRow = p.feature === 'country' ? null : p.feature === 'region' ? ix.countryRow.get(p.country) ?? null : region ?? null;
  const label = p.feature === 'country' ? name : p.feature === 'region' ? `${name}, ${country}` : region ? `${name}, ${region.name}` : `${name}, ${country}`;
  const cut = restrictedInside(p, restricted), except = cut.length > 1 ? `${cut.slice(0, -1).join(', ')} and ${cut[cut.length - 1]}` : cut[0];
  const names = [...((titles ??= placeNames([...gridPlaces(), ...ix.places.filter((r) => r.feature === 'region' && !inGrid(r))])).get(p.slug) ?? [label, name]), ...(p.feature === 'country' && name.includes(' and ') ? [name.replaceAll(' and ', '-')] : [])];
  return { ...(except ? { except } : {}), names, slug: p.slug, name, label, kind: p.feature, country, population: p.population, parent: parentRow ? { slug: parentRow.slug, name: tidy(parentRow.name) } : null };
}
export function nearby(p: WorldPlace, n = 6): WorldPlace[] {
  if (p.lat === null || p.lng === null) return [];
  const g = index().grid; const cy = Math.floor(p.lat * 2), cx = Math.floor(p.lng * 2); const found: Array<[number, WorldPlace]> = [];
  for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) for (const q of g.get(`${cy + dy},${cx + dx}`) ?? []) if (q !== p && q.population !== null) found.push([(q.lat! - p.lat) ** 2 + ((q.lng! - p.lng) * Math.cos((p.lat * Math.PI) / 180)) ** 2, q]);
  return found.sort((a, b) => a[0] - b[0] || (a[1].slug < b[1].slug ? -1 : 1)).slice(0, n).map(([, q]) => q);
}
export function childrenOf(p: WorldPlace, n = 24): WorldPlace[] {
  return (index().children.get(p.slug) ?? []).filter(inGrid).sort((a, b) => (b.population ?? 0) - (a.population ?? 0) || (a.slug < b.slug ? -1 : 1)).slice(0, n);
}
/** The countries the card is offered in. */
export const countries = (restricted: ReadonlySet<string> = NONE): WorldPlace[] => index().set.byFeature('country').filter((r) => !isRestricted(r, restricted)).sort((a, b) => a.name.localeCompare(b.name, 'en'));
