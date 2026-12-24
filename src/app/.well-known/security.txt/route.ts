import { ORIGIN } from '@/lib/site';
import { termsData } from '@/server/terms';

// RFC 9116: how to report a security problem. The contact is the one on the transparency page. The date is always ahead,
// because the file is made when it is asked for.
export const dynamic = 'force-dynamic';
export async function GET() {
  const contact = (await termsData())?.security_contact;
  if (!contact) return new Response('Try again in a minute.', { status: 503, headers: { 'content-type': 'text/plain; charset=utf-8', 'retry-after': '60' } });
  const expires = new Date(Date.now() + 180 * 86400_000); expires.setUTCHours(0, 0, 0, 0);
  const lines = [`Contact: mailto:${contact}`, `Expires: ${expires.toISOString().replace('.000', '')}`, 'Preferred-Languages: en', `Canonical: ${ORIGIN}/.well-known/security.txt`, `Policy: ${ORIGIN}/transparency`];
  return new Response(`${lines.join('\n')}\n`, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}
