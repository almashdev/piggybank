import { ogSvg } from '@almash/kit/src/seo/og.ts';

// The share image: an SVG card in the brand colours (1200 by 630), cached for a week.
export function GET(req: Request) {
  const u = new URL(req.url);
  const title = (u.searchParams.get('title') ?? 'PiggyBank').slice(0, 120), kicker = u.searchParams.get('kicker')?.slice(0, 40) ?? undefined;
  return new Response(ogSvg({ title, kicker, brand: 'PiggyBank', style: { background: '#0b0b10', foreground: '#f4f3f7', accent: '#ff4fa3' } }),
    { headers: { 'content-type': 'image/svg+xml; charset=utf-8', 'cache-control': 'public, max-age=86400, s-maxage=604800' } });
}
