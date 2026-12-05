import { notFound } from 'next/navigation';
import { SeoPage, seoMetadata } from '@/features/seo/SeoPage';
import { MOD_KEYS, parseMods } from '@/lib/seo-grid/grid';

// Variants of a coin page and of a coin and network page (REQ-071):
//   /spend/<coin>[/at/<category>][/for/<use>][/in/<place>]   and   /spend/<coin>/<network>[same]
// The second path segment is a network, or a modifier key when the page is a coin page. A wrong order or an unknown category, use or place answers 404.
type P = { params: Promise<{ coin: string; network: string; rest: string[] }> };
export const dynamic = 'force-dynamic';
const read = async (params: P['params']) => {
  const p = await params; const coinPage = (MOD_KEYS as readonly string[]).includes(p.network);
  const mods = parseMods(coinPage ? [p.network, ...p.rest] : p.rest);
  return { coin: p.coin, network: coinPage ? undefined : p.network, mods };
};
export async function generateMetadata({ params }: P) { const x = await read(params); return x.mods ? seoMetadata(x.network ? 'spend_pair' : 'spend_coin', x.coin, x.network, undefined, x.mods) : { title: 'Page not found', robots: { index: false, follow: false } }; }
export default async function Page({ params }: P) { const x = await read(params); if (!x.mods) notFound(); return <SeoPage family={x.network ? 'spend_pair' : 'spend_coin'} a={x.coin} b={x.network} mods={x.mods} />; }
