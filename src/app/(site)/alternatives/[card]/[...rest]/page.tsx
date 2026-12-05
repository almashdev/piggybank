import { notFound } from 'next/navigation';
import { SeoPage, seoMetadata } from '@/features/seo/SeoPage';
import { parseMods } from '@/lib/seo-grid/grid';

// /alternatives/<card>[/for/<use>][/in/<place>] (REQ-071)
type P = { params: Promise<{ card: string; rest: string[] }> };
export const dynamic = 'force-dynamic';
export async function generateMetadata({ params }: P) { const p = await params; const m = parseMods(p.rest, { cats: false }); return m ? seoMetadata('alternatives', p.card, undefined, undefined, m) : { title: 'Page not found', robots: { index: false, follow: false } }; }
export default async function Page({ params }: P) { const p = await params; const m = parseMods(p.rest, { cats: false }); if (!m) notFound(); return <SeoPage family="alternatives" a={p.card} mods={m} />; }
