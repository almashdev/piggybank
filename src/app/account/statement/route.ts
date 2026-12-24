import { getHolder, hGet } from '@/server/account';
import { statementCsv, statementPdf, type Statement } from '@/features/card/statement';
import { MONTH, statementName, YEAR } from '@/server/mobile-account-lib';

// A statement for the signed-in cardholder, as CSV or PDF, for a month (?month=YYYY-MM) or a year (?month=YYYY).
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const h = await getHolder();
  if (!h) return new Response('Sign in first.', { status: 401, headers: { 'cache-control': 'no-store' } });
  if (h.view_as) return new Response('Statements are closed in a read-only view.', { status: 403, headers: { 'cache-control': 'no-store' } });
  const u = new URL(req.url), m = u.searchParams.get('month') ?? '', fmt = u.searchParams.get('format') === 'pdf' ? 'pdf' : 'csv';
  if (!MONTH.test(m) && !YEAR.test(m)) return new Response('Choose a month as YYYY-MM, or a year as YYYY.', { status: 400, headers: { 'cache-control': 'no-store' } });
  const s = await hGet<Statement>(h, 'statement', YEAR.test(m) ? { year: m } : { month: `${m}-01` });
  const head = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-disposition': `attachment; filename="${statementName(m, fmt)}"` };
  if (fmt === 'pdf') return new Response(Buffer.from(await statementPdf(s)), { headers: { ...head, 'content-type': 'application/pdf' } });
  return new Response(statementCsv(s), { headers: { ...head, 'content-type': 'text/csv; charset=utf-8' } });
}
