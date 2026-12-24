import { robotsTxt } from '@almash/kit/src/seo/robots.ts';
import { ORIGIN } from '@/lib/site';
import { searchState } from '@/server/seo';

export const dynamic = 'force-dynamic';
export async function GET() {
  const s = await searchState();
  const closed = s.closed || process.env.APP_ENV === 'staging';
  // query-string views of the programmatic trees are never crawled; the sign-in, portals and API are private
  const txt = robotsTxt({ origin: ORIGIN, closed, sitemaps: ['/sitemap.xml'], privatePaths: ['/admin', '/staff', '/investor', '/account', '/fake-issuer/', '/widget/', '/sign-in', '/api/', '/go/', '/r/', '/partners/', '/search', '/unsubscribe', '/status/updates', '/transparency/statement/', '/spend/*?', '/top-up/*?', '/compare/*?', '/alternatives/*?'] });
  return new Response(txt, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}
