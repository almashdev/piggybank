import { callFile, readCall } from '@/server/calls';

// Add to calendar: the call as a calendar file, for whoever has its private link.
export const dynamic = 'force-dynamic';
export async function GET(_: Request, { params }: { params: Promise<{ token: string }> }) {
  const c = await readCall((await params).token);
  return c && c.status === 'planned' ? new Response(callFile(c), { headers: { 'content-type': 'text/calendar; charset=utf-8', 'content-disposition': 'attachment; filename="piggybank-call.ics"', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } })
    : new Response('Not found.', { status: 404, headers: { 'cache-control': 'no-store' } });
}
