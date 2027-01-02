import { ipHash } from '@/lib/server/session';
import { fileResponse } from '@/server/files';
import { invoicePageFile } from '@/server/sent-invoice';

// The PDF of the invoice on the payer's page.
export const dynamic = 'force-dynamic';
export async function GET(_: Request, { params }: { params: Promise<{ key: string }> }) {
  const f = await invoicePageFile((await params).key, await ipHash());
  return f ? fileResponse(f, f.name) : new Response('Not found.', { status: 404, headers: { 'cache-control': 'no-store' } });
}
