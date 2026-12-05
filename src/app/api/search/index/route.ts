import { NextResponse } from 'next/server';
import { FAQ } from '@/features/site/content';
import { dialogItems } from '@/features/search/dialog-items';
import type { SearchItem } from '@/features/search/index-items';
import { FIXED_PAGES } from '@/lib/site';
import { careers, seoHub } from '@/server/seo';

// The header search's public list: pages, questions, the coin and comparison pages that pass the quality gate and open roles.
// No cookies, no personal data, cached for a minute.
export const dynamic = 'force-dynamic';
export async function GET() {
  const [hub, jobs] = await Promise.all([seoHub(), careers()]);
  const items: SearchItem[] = [
    ...FIXED_PAGES.filter((p) => p.path !== '/play').map((p) => ({ path: p.path, title: p.name, text: p.note, kind: 'Page' as const })),
    ...FAQ.map((f) => ({ path: '/faq', title: f.question, text: f.answer, kind: 'Question' as const })),
    ...hub.map((h) => ({ path: h.path, title: h.label, text: h.family === 'compare' || h.family === 'alternatives' ? `PiggyBank beside ${h.label}` : `Top up the card with ${h.label}`, kind: 'Guide' as const })),
    ...jobs.map((j) => ({ path: `/careers/${j.slug}`, title: j.title, text: j.summary, kind: 'Role' as const }))
  ];
  return NextResponse.json({ items: dialogItems(items) }, { headers: { 'cache-control': 'public, max-age=60, s-maxage=60' } });
}
