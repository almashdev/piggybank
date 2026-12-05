import { notFound } from 'next/navigation';
import { CompareCoins, compareMetadata } from '@/features/seo/CompareCoins';
import { SeoPage, seoMetadata } from '@/features/seo/SeoPage';
import { parseMods } from '@/lib/seo-grid/grid';

// /compare/coins/<a>-vs-<b>, /compare/networks/<coin>/<a>-vs-<b>, and /compare/<card>-vs-piggybank[/for/<use>][/in/<place>] (REQ-071)
type P = { params: Promise<{ slug: string; rest: string[] }> };
export const dynamic = 'force-dynamic';
const card = (slug: string) => /^(.+)-vs-piggybank$/i.exec(slug)?.[1] ?? null;
export async function generateMetadata({ params }: P) {
  const p = await params;
  if (p.slug === 'coins' || p.slug === 'networks') return compareMetadata([p.slug, ...p.rest]);
  const c = card(p.slug), m = parseMods(p.rest, { cats: false });
  return c && m ? seoMetadata('compare', c, undefined, undefined, m) : { title: 'Page not found', robots: { index: false, follow: false } };
}
export default async function Page({ params }: P) {
  const p = await params;
  if (p.slug === 'coins' || p.slug === 'networks') return <CompareCoins segs={[p.slug, ...p.rest]} />;
  const c = card(p.slug), m = parseMods(p.rest, { cats: false });
  if (!c || !m) notFound();
  return <SeoPage family="compare" a={c} mods={m} />;
}
