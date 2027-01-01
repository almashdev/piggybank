import { call } from '@/lib/db/repo';
import { readBody } from '@/lib/server/body';
import { verifySns, sesEvents } from '@almash/kit/src/email/sns.ts';

// Bounces and complaints from the email provider (an SNS topic). The signature is verified on the raw body against
// the topic set in SES_SNS_TOPIC_ARN; anything else is refused. A bounce or complaint suppresses the address, when it is one we wrote to.
const MAX_AGE_MS = 3600_000;
export async function POST(req: Request) {
  const body = await readBody(req, 512_000);
  if (!body) return new Response('too large', { status: 413 });
  const raw = body.toString('utf8');
  const topic = process.env.SES_SNS_TOPIC_ARN;
  if (!topic) return new Response('refused', { status: 401 });
  const v = await verifySns(raw, { topicArn: topic });
  if (!v.ok) return new Response('invalid signature', { status: 400, headers: { 'cache-control': 'no-store' } });
  // a genuine notice recorded and sent again later is refused: SNS signs its Timestamp, so the age cannot be faked
  const at = Date.parse(v.message.Timestamp);
  if (!Number.isFinite(at) || Math.abs(Date.now() - at) > MAX_AGE_MS) return new Response('too old', { status: 400, headers: { 'cache-control': 'no-store' } });
  if (v.message.Type === 'SubscriptionConfirmation' && v.message.SubscribeURL) { await fetch(v.message.SubscribeURL, { signal: AbortSignal.timeout(5000) }).catch(() => null); return Response.json({ ok: true }); }
  for (const e of sesEvents(v.message.Message ?? '')) await call('email_bounced', { p_address: e.email, p_reason: e.kind, p_message_id: e.messageId || null });
  return Response.json({ ok: true });
}
