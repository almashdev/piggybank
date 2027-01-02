import { indexNowKey } from '@almash/kit/src/seo/indexnow.ts';
import { ORIGIN } from '@/lib/site';
import { searchState } from '@/server/seo';

// The IndexNow key file: proves this site owns the key the tick sends with its pages. With no key set, the key is made from the address, so
// it can never be missing.
export const dynamic = 'force-dynamic';
export async function GET() {
  return new Response(indexNowKey(ORIGIN, (await searchState()).indexnow_key), { headers: { 'content-type': 'text/plain; charset=utf-8' } });
}
