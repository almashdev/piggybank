import { getSession, read } from '@/lib/server/session';
import { calendarAnswer } from '@/server/calendar';

// Add to calendar: a planned interview as a calendar file.
export const dynamic = 'force-dynamic';
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const s = await getSession();
  return s?.aal === 'aal2' ? calendarAnswer(read, 'interview', (await params).id) : new Response('Not found.', { status: 404, headers: { 'cache-control': 'no-store' } });
}
