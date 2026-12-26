import { getHolder } from '@/server/account';
import { businessInvoicePdf } from '@/server/business-invoice';
import { fileResponse } from '@/server/files';

// One invoice of the signed-in person's own business as a PDF.
export const dynamic = 'force-dynamic';
export async function GET(_: Request, { params }: { params: Promise<{ id: string }> }) {
  const h = await getHolder(), f = h ? await businessInvoicePdf(h.sid, (await params).id) : null;
  if (!f) return new Response('Not found.', { status: 404, headers: { 'cache-control': 'no-store' } });
  return fileResponse({ body: f.pdf, contentType: 'application/pdf' }, f.name);
}
