import { robotsTxt } from '@almash/kit/src/seo/robots.ts';
import { indexTotal, MAX_FILES } from '@almash/kit/src/seo/page-files.ts';
import { ORIGIN } from '@/lib/site';
import { stageOf } from '@/lib/stage';
import { searchState } from '@/server/seo';
import { FIRST_FILES, seoParts } from '@/server/seo-grid';

export const dynamic = 'force-dynamic';
export async function GET() {
  const s = await searchState();
  const closed = s.closed || stageOf() === 'staging';
  // every index is named; when the lists cannot be read the first one is, and it leads to the strongest files
  const total = closed ? 1 : await seoParts().then((p) => indexTotal(p, { files: MAX_FILES - FIRST_FILES.length }), () => 1);
  // query-string views of the programmatic trees are never crawled; the sign-in, portals and API are private
  const txt = robotsTxt({ origin: ORIGIN, closed, sitemaps: ['/sitemap.xml', ...Array.from({ length: total - 1 }, (_, i) => `/sitemaps/index-${i + 2}.xml`)], privatePaths: ['/admin', '/staff', '/investor', '/account', '/tg', '/fake-issuer/', '/widget/', '/sign-in', '/api/', '/go/', '/r/', '/partners/', '/sign/', '/invoice/', '/call/', '/search', '/unsubscribe', '/status/updates', '/transparency/statement/', '/spend/*?', '/top-up/*?', '/compare/*?', '/alternatives/*?'] });
  return new Response(txt, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}
