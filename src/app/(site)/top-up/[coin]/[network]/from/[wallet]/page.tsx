import { SeoPage, seoMetadata } from '@/features/seo/SeoPage';

type P = { params: Promise<{ coin: string; network: string; wallet: string }> };
export const dynamic = 'force-dynamic';
export async function generateMetadata({ params }: P) { const p = await params; return seoMetadata('topup', p.coin, p.network, p.wallet); }
export default async function Page({ params }: P) { const p = await params; return <SeoPage family="topup" a={p.coin} b={p.network} c={p.wallet} />; }
