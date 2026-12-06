import { call } from '@/lib/db/repo';
import { getSession } from '@/lib/server/session';
import { ledgerPdf } from '@almash/kit/ledger/pdf';
import { VIEWS, isDay, isView, ledgerCsv, ledgerTables } from '@almash/kit/ledger';

// A ledger view for the accountant, as CSV or PDF: the same read and tables as the Accounting page. The database checks
// the session, the second step and the role; nothing is cached.
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const s = await getSession();
  if (!s || s.aal !== 'aal2') return new Response('Sign in to continue.', { status: 401 });
  const u = new URL(req.url).searchParams;
  const view = u.get('view') ?? '';
  if (!isView(view)) return new Response('Choose a view.', { status: 404 });
  const p = { view, ...(isDay(u.get('from') ?? '') ? { from: u.get('from') } : {}), ...(isDay(u.get('to') ?? '') ? { to: u.get('to') } : {}), ...(/^\d{4}$/.test(u.get('account') ?? '') ? { account: u.get('account') } : {}) };
  try {
    const d = await call<Record<string, unknown>>('door', { p_sid: s.sid, p_call: 'admin_read', p_name: 'accounting', p });
    const name = `piggybank-${VIEWS[view].toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${String(d.from)}-to-${String(d.to)}`;
    const head = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };
    const words = { party: 'Partner', payee: 'Partner' };
    if (u.get('format') === 'pdf') {
      const body = await ledgerPdf(`PiggyBank: ${VIEWS[view]}`, `${view === 'tb' || view === 'bs' ? `As of ${String(d.to)}` : `${String(d.from)} to ${String(d.to)}`}, in ${String(d.currency)}`, ledgerTables(d, false, words));
      return new Response(Buffer.from(body), { headers: { ...head, 'content-type': 'application/pdf', 'content-disposition': `attachment; filename="${name}.pdf"` } });
    }
    return new Response(ledgerCsv(ledgerTables(d, true, words)), { headers: { ...head, 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="${name}.csv"` } });
  } catch { return new Response('The books could not be read.', { status: 422 }); }
}
