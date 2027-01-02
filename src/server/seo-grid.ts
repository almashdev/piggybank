import 'server-only';
import type { PagePart } from '@almash/kit/src/seo/page-files.ts';
import { isoDay } from '@almash/kit/time';
import { answerPages } from '@/features/site/answers';
import { LETTERS } from '@/lib/seo-grid/crypto';
import { FIXED_PAGES } from '@/lib/site';
import { answerPath } from '@almash/kit/answers';
import { compareBases } from '@/lib/seo-grid/grid';
import { gridParts, type Bases } from '@/lib/seo-grid/parts';
import { careers, seoSitemap, type SitemapRow } from '@/server/seo';
import { restrictedPlaces, siteData, siteGuides } from './site-data';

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

/** Every page of the site that is not part of a grid, with the day its own content changed (null where that day is unknown, never the
 *  time of the request): /sitemaps/pages.xml, the notices to Bing and the pages Search Console is asked about. No page is left out. */
export async function sitePages(): Promise<SitemapRow[]> {
  const [rows, jobs, d, guides, bases] = await Promise.all([seoSitemap(), careers(), siteData(), siteGuides(), gridBases()]);
  const figures = d?.figures_at ?? null, later = (day: string) => (figures && isoDay(figures) > day ? figures : day);
  const at = (p: (typeof FIXED_PAGES)[number]) => (p.path === '/guides' ? guides.map((g) => g.updated_at).sort().at(-1) ?? p.changed : p.priced ? later(p.changed) : p.changed);
  const answers = FIXED_PAGES.find((p) => p.path === '/answers')!;
  return [...FIXED_PAGES.map((p) => ({ path: p.path, lastmod: at(p) })), ...answerPages(d).map((a) => ({ path: answerPath(a), lastmod: at(answers) })), ...guides.map((g) => ({ path: `/guides/${g.slug}`, lastmod: g.updated_at })),
    ...jobs.map((j) => ({ path: `/careers/${j.slug}`, lastmod: j.updated_at })), ...rows.map((r) => ({ path: r.path, lastmod: r.lastmod })), ...bases.compare.filter((b) => /^\/compare\/(coins|networks)\//.test(b)).map((b) => ({ path: b, lastmod: null })),
    ...LETTERS.map((l) => ({ path: `/crypto-list/${l}`, lastmod: null }))];
}
