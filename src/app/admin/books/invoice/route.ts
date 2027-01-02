import { getSession, read } from '@/lib/server/session';
import { fileResponse } from '@/server/files';
import { invoiceFile } from '@/server/sent-invoice';

// The PDF of an invoice to anyone, for an Admin: a draft to look at before it is sent, or what was sent.
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const s = await getSession(), f = s?.aal === 'aal2' ? await invoiceFile((name, p) => read('admin', name, p), new URL(req.url).searchParams.get('id') ?? '').catch(() => null) : null;
  return f ? fileResponse(f, f.name) : new Response('Not found.', { status: 404, headers: { 'cache-control': 'no-store' } });
}
