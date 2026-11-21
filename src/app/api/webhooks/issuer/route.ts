import { handleIssuerWebhook } from '@/server/card';

// The card issuer's webhooks. The adapter checks the signature on the raw body (5-minute tolerance) and refuses
// anything else before it is read; the event is stored, acknowledged and applied once.
export const dynamic = 'force-dynamic';
export async function POST(req: Request) {
  const raw = Buffer.from(await req.arrayBuffer());
  if (raw.length > 256_000) return new Response('too large', { status: 413 });
  const headers: Record<string, string> = {};
  req.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
  const r = await handleIssuerWebhook(headers, raw).catch(() => ({ status: 500 }));
  return new Response(r.status === 200 ? 'ok' : 'refused', { status: r.status, headers: { 'cache-control': 'no-store' } });
}
