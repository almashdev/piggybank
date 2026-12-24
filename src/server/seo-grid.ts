import 'server-only';
import { evidencedCategories, seoSitemap } from '@/server/seo';
import { compareBases, type Family, type Scope } from '@/lib/seo-grid/grid';
import { catBySlug } from '@/lib/seo-grid/dims';
import { reviewedPlaces } from '@/lib/seo-grid/places';
import { restrictedPlaces } from './site-data';

/** The sitemap families of the grid, built from the base pages that pass the quality gate (app.seo_sitemap): a variant is listed only
 *  when its base page is, so a base page that stops passing takes all its variants out at once. Categories join the sitemaps when the
 *  database shows enough settled payments (app.seo_evidenced_categories); places only after review (dims.ts). */
export interface GridFamilies { spend: Family; compare: Family; scope: Scope; lastmod: Map<string, string> }
export async function gridFamilies(): Promise<GridFamilies> {
  const rows = await seoSitemap(); const lastmod = new Map<string, string>();
  const spend: string[] = [], cards: string[] = [], coins: string[] = [], pairs: Array<{ coin: string; network: string }> = [];
  for (const r of [...rows].sort((a, b) => (a.path < b.path ? -1 : 1))) {
    if (r.lastmod) lastmod.set(r.path, r.lastmod);
    let m: RegExpExecArray | null;
    if ((m = /^\/spend\/([a-z0-9-]+)$/.exec(r.path))) { spend.push(r.path); coins.push(m[1]!); }
    else if ((m = /^\/spend\/([a-z0-9-]+)\/([a-z0-9-]+)$/.exec(r.path))) { spend.push(r.path); pairs.push({ coin: m[1]!, network: m[2]! }); }
    else if (/^\/(compare\/[a-z0-9-]+-vs-piggybank|alternatives\/[a-z0-9-]+)$/.test(r.path)) cards.push(r.path);
  }
  const scope: Scope = { cats: (await evidencedCategories()).filter((c) => !!catBySlug(c)).sort(), places: reviewedPlaces(await restrictedPlaces()) };
  return { spend: { name: 'spend', bases: spend, cats: true }, compare: { name: 'compare', bases: [...cards, ...compareBases(coins, pairs)], cats: false }, scope, lastmod };
}
