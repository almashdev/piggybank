import { fileResponse, indexResponse, SITEMAP_HEADERS, sitemapLane } from '@almash/kit/src/seo/page-files.ts';
import { urlset } from '@almash/kit/src/seo/sitemap.ts';
import { ORIGIN } from '@/lib/site';
import { call } from '@/lib/db/repo';
import { guarded } from '@/lib/sitemap-guard';
import { FIRST_FILES, seoParts, sitePages } from '@/server/seo-grid';

// One sitemap file: pages.xml (the fixed, answer, guide, career and base pages), index-<n>.xml from the second index on, or <family>-<n>.xml,
// 50,000 addresses worked out from the number (lib/seo-grid/parts.ts). At most two are made at once: readers go first.
export const dynamic = 'force-dynamic';
const OWN = { ...SITEMAP_HEADERS, 'cache-control': 'public, max-age=3600' };
export const GET = async (_req: Request, { params }: { params: Promise<{ file: string }> }) => {
  const name = (await params).file, index = /^index-([2-9]|[1-9]\d{1,3})\.xml$/.exec(name);
  return guarded(() => sitemapLane(async () => {
    if (index) return indexResponse(ORIGIN, await seoParts(), Number(index[1]), { first: FIRST_FILES });
    if (name !== 'pages.xml') return fileResponse(ORIGIN, await seoParts(), name);
    return new Response(urlset(ORIGIN, await sitePages()), { headers: OWN });
  }), `/sitemaps/${name}`, (path, reason) => call('site_error_log', { p: { kind: 'server', path: '/sitemaps', message: `Sitemap file ${path} failed: ${reason}` } }));
};
