import { authDecision, cardIssuer } from '@/server/card';
import type { AuthRequest } from '@/integrations/issuer';
import { readBody } from '@/lib/server/body';

// JIT: the issuer asks before each card payment and must get an answer inside its budget. Signed like a webhook; the
// rules are one database function, so the answer is fast and the same whichever issuer is connected.
export const dynamic = 'force-dynamic';
export async function POST(req: Request) {
  const raw = await readBody(req, 64_000);
  if (!raw) return new Response('too large', { status: 413 });
  const headers: Record<string, string> = {};
  req.headers.forEach((v, k) => { headers[k.toLowerCase()] = v; });
  const a = await cardIssuer();
  if (!a || !a.verifyWebhook(headers, raw)) return new Response('refused', { status: 401 });
  let r: AuthRequest;
  try {
    const b = JSON.parse(raw.toString('utf8')) as AuthRequest;
    if (typeof b.authId !== 'string' || typeof b.cardId !== 'string' || !Number.isInteger(b.amount) || b.amount < 0) throw new Error('bad');
    r = { authId: b.authId.slice(0, 80), cardId: b.cardId.slice(0, 80), amount: b.amount, currency: String(b.currency ?? 'USD').slice(0, 3), merchant: { name: String(b.merchant?.name ?? 'Merchant').slice(0, 80), id: b.merchant?.id ? String(b.merchant.id).slice(0, 60) : undefined },
      mcc: Number.isInteger(b.mcc) ? b.mcc : 0, channel: (['online', 'pos', 'contactless', 'atm'].includes(b.channel) ? b.channel : 'online'), country: /^[A-Z]{2}$/.test(String(b.country)) ? b.country : 'US',
      ...(Number.isInteger(b.billingAmount) && b.billingAmount! >= 0 ? { billingAmount: b.billingAmount, billingCurrency: String(b.billingCurrency ?? '').slice(0, 3) } : {}) };
  } catch { return new Response('bad request', { status: 400 }); }
  // an error answers a decline (fail closed), never an approval
  const d = await authDecision.decide(r).catch(() => ({ approve: false, declineCode: 'issuer_unavailable' as const }));
  return Response.json(d, { headers: { 'cache-control': 'no-store' } });
}
