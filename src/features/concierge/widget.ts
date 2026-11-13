// The embeddable offers widget. Only this route may be framed, and only by the origins an Admin listed for that
// business; every other page keeps frame-ancestors 'none'. No script, no cookie, no third-party request.
const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ORIGIN = /^https:\/\/[a-z0-9.-]+(:[0-9]+)?$/;

export function widgetCsp(allowedOrigins: readonly string[]): string {
  const ok = allowedOrigins.filter((o) => ORIGIN.test(o));
  return [`default-src 'none'`, `style-src 'unsafe-inline'`, `img-src 'self'`, `base-uri 'none'`, `form-action 'none'`, `frame-ancestors ${ok.length ? ok.join(' ') : "'none'"}`].join('; ');
}
export interface WidgetOffer { id: string; title: string; summary: string }
export function widgetHtml(o: { business: string; offers: readonly WidgetOffer[]; origin: string }): string {
  const items = o.offers.map((x) => `<li><h2>${esc(x.title)}</h2><p>${esc(x.summary)}</p><a href="${esc(o.origin)}/account/concierge?offer=${esc(x.id)}" target="_top" rel="noopener">Ask for this offer</a></li>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${esc(o.business)} offers for PiggyBank cardholders</title>
<style>body{margin:0;padding:16px;background:#0b0b10;color:#f4f3f7;font:16px/1.5 -apple-system,Segoe UI,Roboto,Arial,sans-serif}h1{font-size:18px;margin:0 0 12px}ul{list-style:none;margin:0;padding:0;display:grid;gap:12px}li{background:#15151d;border:1px solid #2a2a36;border-radius:14px;padding:16px}h2{font-size:16px;margin:0 0 6px}p{margin:0 0 10px;color:#b6b3c2}a{display:inline-block;padding:10px 18px;border-radius:999px;background:#ff4fa3;color:#14060d;font-weight:700;text-decoration:none}small{color:#b6b3c2}</style></head>
<body><h1>${esc(o.business)}: offers for PiggyBank cardholders</h1>${o.offers.length ? `<ul>${items}</ul>` : '<p>No offers right now.</p>'}<p><small>Paid in crypto through PiggyBank.</small></p></body></html>`;
}
