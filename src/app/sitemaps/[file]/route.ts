import { fileResponse, indexResponse, SITEMAP_HEADERS, sitemapLane } from '@almash/kit/src/seo/page-files.ts';
import { isoDay } from '@almash/kit/time';
import { urlset } from '@almash/kit/src/seo/sitemap.ts';
import { FIXED_PAGES, ORIGIN } from '@/lib/site';
import { keyPageOpen } from '@/features/site/key-pages';
import { careers, gameOn, reviewsPublic, seoSitemap } from '@/server/seo';
import { call } from '@/lib/db/repo';
import { guarded } from '@/lib/sitemap-guard';
import { FIRST_FILES, gridBases, seoParts } from '@/server/seo-grid';
import { siteData, siteGuides } from '@/server/site-data';
import { LETTERS } from '@/lib/seo-grid/crypto';

// One sitemap file: pages.xml (the fixed, career, guide and base pages), index-<n>.xml from the second index on, or <family>-<n>.xml,
// 50,000 addresses worked out from the number (lib/seo-grid/parts.ts). At most two are made at once: readers go first.
export const dynamic = 'force-dynamic';
const OWN = { ...SITEMAP_HEADERS, 'cache-control': 'public, max-age=3600' };
export const GET = async (_req: Request, { params }: { params: Promise<{ file: string }> }) => {
  const name = (await params).file, index = /^index-([2-9]|[1-9]\d{1,3})\.xml$/.exec(name);
  return guarded(() => sitemapLane(async () => {
    if (index) return indexResponse(ORIGIN, await seoParts(), Number(index[1]), { first: FIRST_FILES });
    if (name !== 'pages.xml') return fileResponse(ORIGIN, await seoParts(), name);
    const [rows, jobs, game, rev, d, guides, bases] = await Promise.all([seoSitemap(), careers(), gameOn(), reviewsPublic(), siteData(), siteGuides(), gridBases()]);
    // a date is the day the page's own content changed, never the time of the request; where that day is unknown there is no date
    const at = (p: (typeof FIXED_PAGES)[number]) => (p.path === '/guides' ? guides.map((g) => g.updated_at).sort().at(-1) ?? p.changed : p.priced && d?.figures_at && isoDay(d.figures_at) > p.changed ? d.figures_at : p.changed);
    // a hub with nothing to list is an empty page: it is noindex and stays out of the sitemap, like the closed game
    const listed = (p: string) => (p === '/play' ? game : p === '/reviews' ? rev.count > 0 : p === '/compare' ? !!d : p === '/spend' ? !!d?.assets.length : p === '/guides' ? guides.length > 0 : keyPageOpen(p, d));
    return new Response(urlset(ORIGIN, [...FIXED_PAGES.filter((p) => listed(p.path)).map((p) => ({ path: p.path, lastmod: at(p) })), ...guides.map((g) => ({ path: `/guides/${g.slug}`, lastmod: g.updated_at })), ...jobs.map((j) => ({ path: `/careers/${j.slug}`, lastmod: j.updated_at })), ...rows.map((r) => ({ path: r.path, lastmod: r.lastmod })), ...bases.compare.filter((b) => /^\/compare\/(coins|networks)\//.test(b)).map((b) => ({ path: b, lastmod: null })), ...LETTERS.map((l) => ({ path: `/crypto-list/${l}`, lastmod: null }))]), { headers: OWN });
  }), `/sitemaps/${name}`, (path, reason) => call('site_error_log', { p: { kind: 'server', path: '/sitemaps', message: `Sitemap file ${path} failed: ${reason}` } }));
};
