import { NextResponse } from 'next/server';
import { call } from '@/lib/db/repo';
import { sha256hex } from '@/lib/crypto/enc';
import { clearHolderCookie } from '@/server/account';
import { queueEmail } from '@/server/mail';

// The link sent to a new email address. Used once within the hour; it moves the account to that address, ends every
// session and tells the old address. Anything else goes back to sign-in with nothing changed.
export const dynamic = 'force-dynamic';
export async function GET(req: Request) {
  const t = new URL(req.url).searchParams.get('t') ?? '';
  const host = req.headers.get('x-forwarded-host') ?? req.headers.get('host');
  const to = (p: string) => NextResponse.redirect(`${host?.startsWith('127.') || host?.startsWith('localhost') ? 'http' : 'https'}://${host}${p}`, { status: 303, headers: { 'cache-control': 'no-store', 'referrer-policy': 'no-referrer' } });
  if (!/^[A-Za-z0-9_-]{20,80}$/.test(t)) return to('/account/sign-in?email=bad');
  const r = await call<{ ok: boolean; old?: string | null; new?: string }>('ch_email_change_finish', { p_token_hash: sha256hex(t) });
  if (!r.ok) return to('/account/sign-in?email=bad');
  // an account made in Telegram had no address before: there is nobody to tell
  if (r.old) await queueEmail('cardholder_security_notice', r.old, { what: 'The email address of your account was changed. This address no longer signs in.' });
  await clearHolderCookie();
  return to('/account/sign-in?email=changed');
}
