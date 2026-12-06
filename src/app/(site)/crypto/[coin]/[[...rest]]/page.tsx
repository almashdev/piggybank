import type { Metadata } from 'next';
import { CryptoView, cryptoMetadata } from '@/features/seo/CryptoView';

// REQ-080: the coin grid. /crypto/<coin>[/<reason>[/<feature>]][/in/<place>]
type Props = { params: Promise<{ coin: string; rest?: string[] }> };
export const dynamic = 'force-dynamic';
export async function generateMetadata({ params }: Props): Promise<Metadata> { const p = await params; return cryptoMetadata(p.coin, p.rest ?? []); }
export default async function Page({ params }: Props) { const p = await params; return <CryptoView slug={p.coin} rest={p.rest ?? []} />; }
