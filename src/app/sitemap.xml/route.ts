import { sitemapIndex } from '@almash/kit/src/seo/sitemap.ts';
import { ORIGIN } from '@/lib/site';
import { call } from '@/lib/db/repo';
import { guarded } from '@/lib/sitemap-guard';
import { familyFiles } from '@/lib/seo-grid/grid';
import { gridFamilies } from '@/server/seo-grid';
import { sitemapFiles } from '@/lib/seo-grid/crypto';

// /sitemap.xml is an index (REQ-071): the fixed, career and base programmatic pages that pass the quality gate (/sitemaps/pages.xml, as
// before), the grid's files by family at 50,000 addresses each, and the hubs of reviewed places. A page is listed only while it passes the gate.
export const dynamic = 'force-dynamic';
export const GET = () => guarded(async () => {
  const fam = await gridFamilies();
  const files = [{ path: '/sitemaps/pages.xml' }, ...(fam.scope.places.length ? [{ path: '/sitemaps/places.xml' }] : []),
    ...(['spend', 'compare'] as const).flatMap((k) => Array.from({ length: familyFiles(fam[k], fam.scope) }, (_, i) => ({ path: `/sitemaps/${k}-${i + 1}.xml` }))), ...Array.from({ length: sitemapFiles() }, (_, i) => ({ path: `/sitemaps/crypto-${i + 1}.xml` }))];
  return new Response(sitemapIndex(ORIGIN, files), { headers: { 'content-type': 'application/xml; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}, '/sitemap.xml', (path, reason) => call('site_error_log', { p: { kind: 'server', path: '/sitemap.xml', message: `Sitemap file ${path} failed: ${reason}` } }));
