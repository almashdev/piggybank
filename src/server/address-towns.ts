import 'server-only';
import { worldRows } from '@/lib/seo-grid/places';
import type { Towns } from '@/features/card/address-help';

// The towns and regions of one country for the address form, from the place list on this server (GeoNames, CC BY 4.0). Nobody's address is
// asked for or sent anywhere: the form asks by country and matches the typed letters on the person's own screen.
const MOST = 2500; // the largest towns: a smaller one is typed in full
const kept = new Map<string, Towns>();
export function townsOf(country: string): Towns {
  if (!/^[A-Z]{2}$/.test(country)) return { regions: [], cities: [] };
  const had = kept.get(country); if (had) return had;
  const rows = worldRows().filter((r) => r.country === country), region = new Map(rows.filter((r) => r.feature === 'region').map((r) => [r.admin1, r.name]));
  const seen = new Set<string>(), cities: Array<[string, string]> = [];
  for (const r of rows.filter((x) => x.feature === 'city').sort((a, b) => (b.population ?? 0) - (a.population ?? 0))) {
    const at = region.get(r.admin1) ?? '', k = `${r.name}|${at}`;
    if (!seen.has(k)) { seen.add(k); cities.push([r.name, at]); }
    if (cities.length === MOST) break;
  }
  const t = { regions: [...region.values()].sort((a, b) => a.localeCompare(b, 'en')), cities };
  kept.set(country, t);
  return t;
}
