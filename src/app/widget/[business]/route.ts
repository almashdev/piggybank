import { call } from '@/lib/db/repo';
import { ORIGIN } from '@/lib/site';
import { widgetCsp, widgetHtml, type WidgetOffer } from '@/features/concierge/widget';

// /widget/<business>: a partner's offers for embedding. The response names who may frame it; the proxy leaves this
// one path's frame rules alone and every other page stays unframeable.
export const dynamic = 'force-dynamic';
export async function GET(_: Request, { params }: { params: Promise<{ business: string }> }) {
  const { business } = await params;
  if (!/^[a-z0-9-]{3,40}$/.test(business)) return new Response('Not found', { status: 404 });
  const d = await call<{ business: { name: string; allowed_origins: string[] } | null; offers: WidgetOffer[] }>('concierge_offers', { p_business: business });
  if (!d.business) return new Response('Not found', { status: 404 });
  return new Response(widgetHtml({ business: d.business.name, offers: d.offers, origin: ORIGIN }), { headers: {
    'content-type': 'text/html; charset=utf-8', 'content-security-policy': widgetCsp(d.business.allowed_origins), 'cache-control': 'public, max-age=300',
    'x-robots-tag': 'noindex', 'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin' } });
}
