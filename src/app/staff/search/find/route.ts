import { rankItems } from '@almash/kit/src/search/rank.ts';
import { getSession, isAdmin, read } from '@/lib/server/session';
import { menuFor } from '@/features/portal/menu';
import { settle } from '@/lib/settle';

// The portal's search dialog: people, cases, payments and chats (database), then pages and settings the person may open.
export const dynamic = 'force-dynamic';
interface H { kind: string; title: string; note: string | null; url: string }
export async function GET(req: Request) {
  const s = await getSession(), q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 80);
  const head = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };
  if (!s || s.aal !== 'aal2') return Response.json({ q, groups: [], signedIn: false }, { headers: head });
  if (q.length < 2) return Response.json({ q, groups: [], signedIn: true }, { headers: head });
  const [hits, sets] = await Promise.all([settle(read<H[]>('staff', 'search', { q }), [], 'search'), isAdmin(s) ? settle(read<Array<{ key: string; label: string; grp: string }>>('admin', 'settings'), [], 'settings') : []]);
  const pages = rankItems(menuFor(s.role).flatMap((g) => g.items.map((i) => ({ t: i.n, s: g.n, h: i.h, g: 'pages', w: i.w }))), q, 6);
  const found = rankItems(sets.map((x) => ({ t: x.label, s: x.grp, h: `/admin/settings?q=${encodeURIComponent(x.key)}`, g: 'settings', w: x.key.replace(/_/g, ' ') })), q, 4);
  const kinds = [...new Set(hits.map((h) => h.kind))];
  const groups = [...kinds.map((k) => ({ key: k.toLowerCase().replace(/\W+/g, '-'), label: k, rows: hits.filter((h) => h.kind === k).map((h) => ({ title: h.title, sub: h.note ?? '', href: h.url })) })),
    { key: 'pages', label: 'Pages', rows: pages.map((p) => ({ title: p.t, sub: p.s ?? '', href: p.h })) },
    { key: 'settings', label: 'Settings', rows: found.map((p) => ({ title: p.t, sub: p.s ?? '', href: p.h })) }].filter((g) => g.rows.length);
  return Response.json({ q, groups, signedIn: true }, { headers: head });
}
