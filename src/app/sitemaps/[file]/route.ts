import { urlset } from '@almash/kit/src/seo/sitemap.ts';
import { FIXED_PAGES } from '@/lib/site';
import { keyPageOpen } from '@/features/site/key-pages';
import { careers, gameOn, reviewsPublic, seoSitemap } from '@/server/seo';
import { FILE_SIZE, familyFiles, familyTotal, familyUrl, perBase } from '@/lib/seo-grid/grid';
import { call } from '@/lib/db/repo';
import { guarded } from '@/lib/sitemap-guard';
import { ORIGIN } from '@/lib/site';
import { foundUrls } from '@/server/found-urls';
import { gridFamilies } from '@/server/seo-grid';
import { restrictedPlaces, siteData, siteGuides } from '@/server/site-data';
import { reviewedPlaces } from '@/lib/seo-grid/places';
import { LETTERS, FILE_SIZE as CRYPTO_FILE, sitemapAt, sitemapFiles, sitemapTotal } from '@/lib/seo-grid/crypto';

// REQ-071: the grid's sitemap files, decoded from their number (base page major, 50,000 addresses a file): spend-N.xml, compare-N.xml,
// and places.xml (the hubs of reviewed places). pages.xml is the fixed, career and base pages (see /sitemap.xml).
export const dynamic = 'force-dynamic';
export const GET = (_req: Request, { params }: { params: Promise<{ file: string }> }) => guarded(async () => {
  const name = (await params).file;
  const headers = { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' };
  if (name === 'pages.xml') {
    // the fixed pages, open roles, and only the programmatic pages that pass the quality gate; a page below the gate is never listed
    const [rows, jobs, game, rev, d, guides, kept] = await Promise.all([seoSitemap(), careers(), gameOn(), reviewsPublic(), siteData(), siteGuides(), foundUrls().catch(() => [])]);
    // a date is the day the page's own content changed, never the time of the request; where that day is unknown there is no date
    const at = (p: (typeof FIXED_PAGES)[number]) => (p.path === '/guides' ? guides.map((g) => g.updated_at).sort().at(-1) ?? p.changed : p.priced && d?.figures_at && d.figures_at.slice(0, 10) > p.changed ? d.figures_at : p.changed);
    // a hub with nothing to list is a thin page: it is noindex and stays out of the sitemap, like the closed game
    const listed = (p: string) => (p === '/play' ? game : p === '/reviews' ? rev.count > 0 : p === '/compare' ? !!d : p === '/spend' ? !!d?.assets.length : p === '/guides' ? guides.length > 0 : keyPageOpen(p, d));
    return new Response(urlset(ORIGIN, [...FIXED_PAGES.filter((p) => listed(p.path)).map((p) => ({ path: p.path, lastmod: at(p) })), ...guides.map((g) => ({ path: `/guides/${g.slug}`, lastmod: g.updated_at })), ...jobs.map((j) => ({ path: `/careers/${j.slug}`, lastmod: j.updated_at })), ...rows.map((r) => ({ path: r.path, lastmod: r.lastmod })), ...kept.map((p) => ({ path: p, lastmod: null })), ...(await gridFamilies()).compare.bases.filter((b) => /^\/compare\/(coins|networks)\//.test(b)).map((b) => ({ path: b, lastmod: null })), ...LETTERS.map((l) => ({ path: `/crypto-list/${l}`, lastmod: null }))]), { headers });
  }
  if (name === 'places.xml') return new Response(urlset(ORIGIN, reviewedPlaces(await restrictedPlaces()).map((s) => ({ path: `/in/${s}`, lastmod: null }))), { headers });
  const cm = /^crypto-(\d{1,6})\.xml$/.exec(name);
  if (cm) { // REQ-080: coin pages with no place, 50,000 addresses a file
    const n = Number(cm[1]); if (!n || n > sitemapFiles()) return new Response('Not found', { status: 404 });
    const from = (n - 1) * CRYPTO_FILE, to = Math.min(from + CRYPTO_FILE, sitemapTotal());
    return new Response(urlset(ORIGIN, Array.from({ length: to - from }, (_, i) => ({ path: sitemapAt(from + i), lastmod: null }))), { headers });
  }
  const m = /^(spend|compare)-(\d{1,6})\.xml$/.exec(name); if (!m) return new Response('Not found', { status: 404 });
  const fam = await gridFamilies(); const f = fam[m[1] as 'spend' | 'compare']; const n = Number(m[2]);
  if (!n || n > familyFiles(f, fam.scope)) return new Response('Not found', { status: 404 });
  const from = (n - 1) * FILE_SIZE, to = Math.min(from + FILE_SIZE, familyTotal(f, fam.scope)), per = perBase(fam.scope, f.cats);
  return new Response(urlset(ORIGIN, Array.from({ length: to - from }, (_, i) => ({ path: familyUrl(f, from + i, fam.scope), lastmod: fam.lastmod.get(f.bases[Math.floor((from + i) / per)]!) ?? null }))), { headers });
}, '/sitemaps', (path, reason) => call('site_error_log', { p: { kind: 'server', path: '/sitemaps', message: `Sitemap file ${path} failed: ${reason}` } }));
