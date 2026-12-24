import { getHolder } from '@/server/account';
import { fileResponse } from '@/server/files';
import { supportPhoto } from '@/server/support-photo';

// A photo the cardholder sent to support.
export const dynamic = 'force-dynamic';
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params, h = await getHolder();
  const f = h && /^[0-9a-f-]{36}$/.test(id) ? await supportPhoto(h, id) : null;
  return f ? fileResponse(f, 'photo') : new Response('Not found.', { status: 404, headers: { 'cache-control': 'no-store' } });
}
