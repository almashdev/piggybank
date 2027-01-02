import { applyList, toCsv, type ListRules } from '@/features/portal/list-query';
import { EXPORTS } from '@/features/portal/lists';
import { getSession, isAdmin, read, write } from '@/lib/server/session';

// The CSV of a list, with the filters of the page it was opened from. Admins only, and each export is in the audit log.
export const dynamic = 'force-dynamic';
export async function GET(req: Request, { params }: { params: Promise<{ list: string }> }) {
  const { list } = await params, s = await getSession(), e = Object.hasOwn(EXPORTS, list) ? EXPORTS[list as keyof typeof EXPORTS] : null;
  if (!e || !s || s.aal !== 'aal2' || !isAdmin(s)) return new Response('Not found', { status: 404 });
  const sp = Object.fromEntries(new URL(req.url).searchParams), all = await read<unknown[]>('staff', e.name, e.p(sp)), rows = applyList('order' in e ? e.order(all, sp) : all, e.def as unknown as ListRules<unknown>, sp);
  await write('admin', 'list_export', { list, rows: rows.length });
  return new Response(`\uFEFF${toCsv(rows, (e.def as unknown as ListRules<unknown>).cols)}`, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="piggybank-${list}.csv"`, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
}
