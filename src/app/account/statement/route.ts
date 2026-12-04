import { getHolder, hGet } from '@/server/account';
import { statementCsv, statementPdf, type Statement } from '@/features/card/statement';

// A month's statement for the signed-in cardholder, as CSV or PDF. ?month=YYYY-MM&format=csv|pdf
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const h = await getHolder();
  if (!h) return new Response('Sign in first.', { status: 401, headers: { 'cache-control': 'no-store' } });
  const u = new URL(req.url), m = u.searchParams.get('month') ?? '', fmt = u.searchParams.get('format') === 'pdf' ? 'pdf' : 'csv';
  if (!/^20\d{2}-(0[1-9]|1[0-2])$/.test(m)) return new Response('Choose a month as YYYY-MM.', { status: 400 });
  const s = await hGet<Statement>(h, 'statement', { month: `${m}-01` });
  const head = { 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', 'content-disposition': `attachment; filename="piggybank-${m}.${fmt}"` };
  if (fmt === 'pdf') return new Response(Buffer.from(await statementPdf(s)), { headers: { ...head, 'content-type': 'application/pdf' } });
  return new Response(statementCsv(s), { headers: { ...head, 'content-type': 'text/csv; charset=utf-8' } });
}
