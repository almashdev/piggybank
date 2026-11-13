import { notFound } from 'next/navigation';
import { SeoPage, seoMetadata } from '@/features/seo/SeoPage';

// /compare/<card>-vs-piggybank
type P = { params: Promise<{ slug: string }> };
const card = (slug: string) => /^(.+)-vs-piggybank$/i.exec(slug)?.[1] ?? null;
export const dynamic = 'force-dynamic';
export async function generateMetadata({ params }: P) { const c = card((await params).slug); return c ? seoMetadata('compare', c) : { title: 'Page not found', robots: { index: false, follow: false } }; }
export default async function Page({ params }: P) { const c = card((await params).slug); if (!c) notFound(); return <SeoPage family="compare" a={c} />; }
