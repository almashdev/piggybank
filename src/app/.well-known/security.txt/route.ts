import { ORIGIN } from '@/lib/site';
import { siteData } from '@/server/site-data';

// Where to report a security problem (RFC 9116), from the setting card_security_contact. The end date moves with each request, a year on.
export const dynamic = 'force-dynamic';
export async function GET() {
  const to = (await siteData())?.security_contact.trim();
  if (!to) return new Response('Not found', { status: 404 });
  const contact = /^(https:|mailto:|tel:)/.test(to) ? to : to.includes('@') && !/\s/.test(to) ? `mailto:${to}` : `${ORIGIN}/contact`;
  const until = new Date(); until.setUTCHours(0, 0, 0, 0); until.setUTCDate(until.getUTCDate() + 364);
  return new Response(`Contact: ${contact}\nExpires: ${until.toISOString()}\nPreferred-Languages: en\nCanonical: ${ORIGIN}/.well-known/security.txt\nPolicy: ${ORIGIN}/transparency\n`, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}
