import { readFile } from 'node:fs/promises';
import { ImageResponse } from 'next/og';
import { OG_SIZE, ogSvg } from '@almash/kit/src/seo/og.ts';
import { conciergePct, num, pct, type SiteData } from '@/features/site/figures';
import { siteData } from '@/server/site-data';
import { cardSvg, pigSvg } from './card-svg';

// The share image (1200 by 630, PNG: chat apps do not show an SVG): the pig, the card, and the page's one figure from the live data.
//   /og?v=home|fees|tiers|vault|concierge|refer     a page with a figure
//   /og?title=<page title>                          every other page
export const dynamic = 'force-dynamic';
interface View { big: string; small: string; tier: string }
const VIEWS: Readonly<Record<string, (d: SiteData | null) => View>> = {
  home: () => ({ big: 'Crypto in. Card out.', small: 'All in one Telegram chat.', tier: 'piglet' }),
  fees: (d) => ({ big: d ? `${pct(d.fee_bps)}. That is the fee.` : 'One fee, when you top up', small: 'Paying, refunds, declines and disputes are $0.', tier: 'piglet' }),
  tiers: (d) => ({ big: 'Three cards, one fee', small: d ? `${d.tiers.map((t) => num(t.rate)).join(', ').replace(/, (?=[^,]*$)/, ' or ')} points for every $1.` : 'Points for every dollar you spend.', tier: 'truffle' }),
  vault: (d) => ({ big: 'Yours has a number', small: d ? `${num(d.vault.left)} of ${num(d.vault.total)} metal Vault cards are open.` : 'The numbered metal card.', tier: 'vault' }),
  concierge: (d) => { const p = d ? conciergePct(d) : null; return { big: 'Tell a person what you need booked', small: p === null ? 'You see one price first.' : `Aiming for ${p}% under the public price.`, tier: 'truffle' }; },
  refer: () => ({ big: 'Friends spend, you earn a share', small: 'With your PiggyBank card.', tier: 'piglet' })
};
const uri = (svg: string) => `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
let font: Promise<Buffer | null> | null = null;
const heading = () => (font ??= readFile(new URL('./heading.ttf', import.meta.url)).catch(() => null));
const h = (type: string, style: Record<string, unknown>, children?: unknown, more: Record<string, unknown> = {}) => ({ type, props: { style: { display: 'flex', ...style }, ...more, ...(children === undefined ? {} : { children }) } });

export async function GET(req: Request) {
  const q = new URL(req.url).searchParams, key = q.get('v') ?? '', title = (q.get('title') ?? 'PiggyBank').slice(0, 90);
  const cache = { 'cache-control': 'public, max-age=86400, s-maxage=604800, stale-while-revalidate=86400' };
  const v = VIEWS[key]?.(await siteData()) ?? { big: title, small: 'The crypto card in Telegram', tier: 'piglet' };
  try {
    const f = await heading();
    const el = h('div', { width: '100%', height: '100%', position: 'relative', background: '#0b0b10', color: '#f4f3f7', overflow: 'hidden', ...(f ? { fontFamily: 'Heading' } : {}) }, [
      h('div', { position: 'absolute', left: 0, top: 0, width: 1200, height: 630, backgroundImage: 'radial-gradient(circle at 960px 300px, rgba(255,79,163,0.34), rgba(255,79,163,0) 520px)' }),
      h('img', { position: 'absolute', right: -90, top: 126, transform: 'rotate(-9deg)' }, undefined, { src: uri(cardSvg(v.tier)), width: 600, height: 378 }),
      h('div', { position: 'absolute', left: 72, top: 64, alignItems: 'center', fontSize: 42 }, [h('img', { marginRight: 16 }, undefined, { src: uri(pigSvg(64, { scale: 1 })), width: 64, height: 64 }), h('div', {}, 'PiggyBank')]),
      h('div', { position: 'absolute', left: 72, bottom: 72, width: 580, flexDirection: 'column' }, [h('div', { fontSize: v.big.length > 44 ? 58 : v.big.length > 26 ? 70 : 88, lineHeight: 1.02, letterSpacing: -2 }, v.big), h('div', { marginTop: 24, fontSize: 30, color: '#bdbac9', lineHeight: 1.25 }, v.small)])
    ]);
    const png = await new ImageResponse(el as never, { ...OG_SIZE, ...(f ? { fonts: [{ name: 'Heading', data: f, weight: 800 as const, style: 'normal' as const }] } : {}) }).arrayBuffer();
    return new Response(png, { headers: { 'content-type': 'image/png', ...cache } });
  } catch {   // a drawing error answers with a plain picture, not a broken one
    return new Response(ogSvg({ title: v.big, brand: 'PiggyBank', style: { background: '#0b0b10', foreground: '#f4f3f7', accent: '#ff4fa3' } }), { headers: { 'content-type': 'image/svg+xml; charset=utf-8', ...cache } });
  }
}
