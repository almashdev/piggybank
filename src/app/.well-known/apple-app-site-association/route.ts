import { appleAssociation } from '@/lib/native/shell';

// Universal links: served only once the Apple team id is set on the server (APPLE_TEAM_ID); 404 until then.
export const dynamic = 'force-dynamic';
export function GET() {
  const a = appleAssociation(process.env.APPLE_TEAM_ID);
  return a ? Response.json(a, { headers: { 'cache-control': 'public, max-age=3600' } }) : new Response('not set', { status: 404 });
}
