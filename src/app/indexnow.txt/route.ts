import { searchState } from '@/server/seo';

// The IndexNow key file: proves this site owns the key the tick sends with changed pages.
export const dynamic = 'force-dynamic';
export async function GET() {
  const k = (await searchState()).indexnow_key;
  return k && /^[a-f0-9]{32}$/.test(k) ? new Response(k, { headers: { 'content-type': 'text/plain; charset=utf-8' } }) : new Response('not set', { status: 404 });
}
