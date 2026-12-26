import { call } from '@/lib/db/repo';
import { getSession } from '@/lib/server/session';
import { ledgerAsk, ledgerCsvOf, ledgerName, ledgerPdfOf } from '@/server/ledger-file';

// A ledger view for the accountant, as CSV or PDF: the same read and tables as the Accounting page. The database checks
// the session, the second step and the role; nothing is cached.
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const s = await getSession();
  if (!s || s.aal !== 'aal2') return new Response('Sign in to continue.', { status: 401 });
  const u = new URL(req.url).searchParams, p = ledgerAsk((k) => u.get(k) ?? '');
  if (!p) return new Response('Choose a view.', { status: 404 });
  try {
    const d = await call<Record<string, unknown>>('door', { p_sid: s.sid, p_call: 'admin_read', p_name: 'accounting', p });
    const pdf = u.get('format') === 'pdf', head = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex', 'content-disposition': `attachment; filename="${ledgerName(p.view, d)}.${pdf ? 'pdf' : 'csv'}"` };
    return pdf ? new Response(Buffer.from(await ledgerPdfOf(p.view, d)), { headers: { ...head, 'content-type': 'application/pdf' } }) : new Response(ledgerCsvOf(d), { headers: { ...head, 'content-type': 'text/csv; charset=utf-8' } });
  } catch { return new Response('The books could not be read.', { status: 422 }); }
}
