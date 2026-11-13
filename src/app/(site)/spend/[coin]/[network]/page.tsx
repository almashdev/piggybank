import { SeoPage, seoMetadata } from '@/features/seo/SeoPage';

type P = { params: Promise<{ coin: string; network: string }> };
export const dynamic = 'force-dynamic';
export async function generateMetadata({ params }: P) { const p = await params; return seoMetadata('spend_pair', p.coin, p.network); }
export default async function Page({ params }: P) { const p = await params; return <SeoPage family="spend_pair" a={p.coin} b={p.network} />; }
