import { SeoPage, seoMetadata } from '@/features/seo/SeoPage';

type P = { params: Promise<{ coin: string }> };
export const dynamic = 'force-dynamic';
export async function generateMetadata({ params }: P) { const p = await params; return seoMetadata('spend_coin', p.coin); }
export default async function Page({ params }: P) { const p = await params; return <SeoPage family="spend_coin" a={p.coin} />; }
