import { receive } from '@/features/mail-in/receive';
import { readBody } from '@/lib/server/body';
import { mailInDeps } from '@/server/mail-in';

// An email somebody sent us: the notice of Amazon SES through its SNS topic. Refused while receiving is off; the signature is checked on the raw body
// against the topic in SES_INBOUND_TOPIC_ARN. Its age is not limited: SNS sends a notice again for an hour, and a second one changes nothing.
export async function POST(req: Request) {
  const body = await readBody(req, 512_000);
  if (!body) return new Response('too large', { status: 413 });
  const d = await mailInDeps();
  if (!d) return new Response('refused', { status: 401 });
  try {
    const r = await receive(body.toString('utf8'), d);
    return new Response(r.say, { status: r.status, headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    console.error('ses-inbound', e instanceof Error ? e.message.slice(0, 200) : 'failed');   // no address, no words
    return new Response('later', { status: 503, headers: { 'cache-control': 'no-store', 'retry-after': '60' } });
  }
}
