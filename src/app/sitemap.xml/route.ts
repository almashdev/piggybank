import { urlset } from '@kit/seo/sitemap.ts';
import { FIXED_PAGES, ORIGIN } from '@/lib/site';
import { publicSettings } from '@/server/public';
import { careers, seoSitemap } from '@/server/seo';

// One file (well under 50,000 URLs at launch): the fixed pages, open roles, and only the programmatic pages that pass
// the quality gate. A page below the gate is never listed.
export const dynamic = 'force-dynamic';
const BUILT = new Date().toISOString();
export async function GET() {
  const [rows, jobs, s] = await Promise.all([seoSitemap(), careers(), publicSettings()]);
  const urls = [
    ...FIXED_PAGES.filter((p) => p.path !== '/play' || s.games_on).map((p) => ({ path: p.path, lastmod: BUILT })),
    ...jobs.map((j) => ({ path: `/careers/${j.slug}`, lastmod: j.updated_at })),
    ...rows.map((r) => ({ path: r.path, lastmod: r.lastmod ?? BUILT }))
  ];
  return new Response(urlset(ORIGIN, urls), { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}
