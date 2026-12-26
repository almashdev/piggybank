import { indexResponse } from '@almash/kit/src/seo/page-files.ts';
import { ORIGIN } from '@/lib/site';
import { call } from '@/lib/db/repo';
import { guarded } from '@/lib/sitemap-guard';
import { FIRST_FILES, seoParts } from '@/server/seo-grid';

// The first sitemap index (REQ-071, REQ-112): the site's own pages and base pages (pages.xml), then every page of the grids, the strongest
// files first. One index names at most 50,000 files; the next ones are /sitemaps/index-2.xml and on, each named in robots.txt.
export const dynamic = 'force-dynamic';
export const GET = () => guarded(async () => indexResponse(ORIGIN, await seoParts(), 1, { first: FIRST_FILES }), '/sitemap.xml', (path, reason) => call('site_error_log', { p: { kind: 'server', path: '/sitemap.xml', message: `Sitemap file ${path} failed: ${reason}` } }));
