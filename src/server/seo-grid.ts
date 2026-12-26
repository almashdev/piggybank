import 'server-only';
import type { PagePart } from '@almash/kit/src/seo/page-files.ts';
import { compareBases } from '@/lib/seo-grid/grid';
import { gridParts, type Bases } from '@/lib/seo-grid/parts';
import { seoSitemap } from '@/server/seo';
import { restrictedPlaces } from './site-data';

/** The base pages of the grids, from the coins, routes and cards that are switched on (app.seo_sitemap). */
export async function gridBases(): Promise<Bases> {
  const spend: string[] = [], cards: string[] = [], coins: string[] = [], pairs: Array<{ coin: string; network: string }> = [];
  for (const { path } of await seoSitemap()) {
    const m = /^\/spend\/([a-z0-9-]+)(?:\/([a-z0-9-]+))?$/.exec(path);
    if (m) { spend.push(path); if (m[2]) pairs.push({ coin: m[1]!, network: m[2] }); else coins.push(m[1]!); }
    else if (/^\/(compare\/[a-z0-9-]+-vs-piggybank|alternatives\/[a-z0-9-]+)$/.test(path)) cards.push(path);
  }
  return { spend, compare: [...cards, ...compareBases(coins, pairs)] };
}
export const seoParts = async (): Promise<PagePart[]> => { const [b, cut] = await Promise.all([gridBases(), restrictedPlaces()]); return gridParts(b, cut); };
/** The site's own file, named before the counted ones in the first index. */
export const FIRST_FILES = ['/sitemaps/pages.xml'];
