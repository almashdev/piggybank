import { call } from '@/lib/db/repo';
import { fileResponse, fileStore } from '@/server/files';

// The published monthly balance statement, as the document an administrator uploaded. Public on purpose.
export const dynamic = 'force-dynamic';
export async function GET(_: Request, { params }: { params: Promise<{ month: string }> }) {
  const { month } = await params;
  const no = () => new Response('There is no document for that month.', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8', 'x-robots-tag': 'noindex' } });
  if (!/^\d{4}-\d{2}$/.test(month)) return no();
  const f = await call<{ key: string } | null>('attestation_file', { p_month: month });
  const file = f && await fileStore().get(f.key);
  return file ? fileResponse(file, `piggybank-balance-statement-${month}.pdf`) : no();
}
