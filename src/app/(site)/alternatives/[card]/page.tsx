import { SeoPage, seoMetadata } from '@/features/seo/SeoPage';

type P = { params: Promise<{ card: string }> };
export const dynamic = 'force-dynamic';
export async function generateMetadata({ params }: P) { const p = await params; return seoMetadata('alternatives', p.card); }
export default async function Page({ params }: P) { const p = await params; return <SeoPage family="alternatives" a={p.card} />; }
