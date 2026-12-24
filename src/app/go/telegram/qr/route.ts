import qrcode from 'qrcode-generator';
import { safeNext } from '@almash/kit/src/security/safe-next.ts';
import { ORIGIN } from '@/lib/site';

// The code a computer shows for a phone to scan: our own /go/telegram link, so a scan is counted like a click.
export function GET(req: Request) {
  const from = safeNext(new URL(req.url).searchParams.get('from'), '/').split('?')[0]!.slice(0, 120);
  const qr = qrcode(0, 'M'); qr.addData(`${ORIGIN}/go/telegram?from=${encodeURIComponent(from)}`); qr.make();
  const n = qr.getModuleCount(); let d = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (qr.isDark(y, x)) d += `M${x + 3} ${y + 3}h1v1h-1z`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 6} ${n + 6}" shape-rendering="crispEdges"><rect width="100%" height="100%" fill="#fff"/><path d="${d}" fill="#0b0b10"/></svg>`;
  return new Response(svg, { headers: { 'content-type': 'image/svg+xml', 'cache-control': 'public, max-age=86400', 'x-robots-tag': 'noindex' } });
}
