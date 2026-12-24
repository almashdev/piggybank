import { webhookProvider } from '@/integrations/funding';
import { depositSeen } from '@/server/deposits';
import { liveRate } from '@/server/card';
import { readBody } from '@/lib/server/body';

// A deposit notice from an optional fallback processor (BTCPay, NOWPayments, OxaPay), only when FUNDING_FALLBACKS
// switches it on. The signature is checked on the raw body and fails closed; the deposit is screened before the
// database may credit it. The default path is the card issuer's own deposit webhook (/api/webhooks/issuer).
export const dynamic = 'force-dynamic';
export async function POST(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const { provider } = await params;
  const p = /^[a-z]{3,20}$/.test(provider) ? webhookProvider(provider) : null;
  const raw = await readBody(req, 64_000);
  if (!raw) return new Response('too large', { status: 413 });
  const headers = Object.fromEntries([...req.headers.entries()].map(([k, v]) => [k.toLowerCase(), v]));
  if (!p || !p.verifyWebhook!(headers, raw)) return new Response('unauthorized', { status: 401 });
  let n;
  try { n = p.parseWebhook!(raw); } catch { return new Response('bad body', { status: 400 }); }
  if (!n) return new Response('ignored', { status: 200 });
  await depositSeen(n, p.name, liveRate);
  return new Response('ok', { status: 200 });
}
