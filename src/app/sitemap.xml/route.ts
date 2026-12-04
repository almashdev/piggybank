import { urlset } from '@kit/seo/sitemap.ts';
import { FIXED_PAGES, ORIGIN } from '@/lib/site';
import { call } from '@/lib/db/repo';
import { guarded } from '@/lib/sitemap-guard';
import { careers, gameOn, reviewsPublic, seoHub, seoSitemap } from '@/server/seo';

// One file (well under 50,000 URLs at launch): the fixed pages, open roles, and only the programmatic pages that pass
// the quality gate. A page below the gate is never listed.
export const dynamic = 'force-dynamic';
const BUILT = new Date().toISOString();
export const GET = () => guarded(async () => {
  const [rows, jobs, game, hub, rev] = await Promise.all([seoSitemap(), careers(), gameOn(), seoHub(), reviewsPublic()]);
  // a hub with nothing to list is a thin page: it is noindex and stays out of the sitemap, like the closed game
  const compare = hub.some((h) => h.family === 'compare' || h.family === 'alternatives'), spend = hub.some((h) => h.family !== 'compare' && h.family !== 'alternatives');
  const listed = (p: string) => (p === '/play' ? game : p === '/reviews' ? rev.count > 0 : p === '/compare' ? compare : p === '/spend' ? spend : true);
  const urls = [
    ...FIXED_PAGES.filter((p) => listed(p.path)).map((p) => ({ path: p.path, lastmod: BUILT })),
    ...jobs.map((j) => ({ path: `/careers/${j.slug}`, lastmod: j.updated_at })),
    ...rows.map((r) => ({ path: r.path, lastmod: r.lastmod ?? BUILT }))
  ];
  return new Response(urlset(ORIGIN, urls), { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}, '/sitemap.xml', (path, reason) => call('site_error_log', { p: { kind: 'server', path: '/sitemap.xml', message: `Sitemap file ${path} failed: ${reason}` } }));
