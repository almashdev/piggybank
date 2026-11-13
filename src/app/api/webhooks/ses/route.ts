import { call } from '@/lib/db/repo';
import { verifySns, sesEvents } from '@kit/email/sns.ts';

// Bounces and complaints from the email provider (an SNS topic). The signature is verified on the raw body against
// the topic set in SES_SNS_TOPIC_ARN; anything else is refused. A bounce or complaint suppresses the address.
export async function POST(req: Request) {
  const raw = await req.text();
  const topic = process.env.SES_SNS_TOPIC_ARN;
  if (!topic) return new Response('refused', { status: 401 });
  const v = await verifySns(raw, { topicArn: topic });
  if (!v.ok) return new Response('invalid signature', { status: 400, headers: { 'cache-control': 'no-store' } });
  if (v.message.Type === 'SubscriptionConfirmation' && v.message.SubscribeURL) { await fetch(v.message.SubscribeURL, { signal: AbortSignal.timeout(5000) }).catch(() => null); return Response.json({ ok: true }); }
  for (const e of sesEvents(v.message.Message ?? '')) await call('email_suppress', { p_address: e.email, p_reason: e.kind });
  return Response.json({ ok: true });
}
