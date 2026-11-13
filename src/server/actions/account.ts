'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { call, dbMessage } from '@/lib/db/repo';
import { randomToken, sha256hex } from '@/lib/crypto/enc';
import { env } from '@/lib/server/env';
import { ipHash } from '@/lib/server/session';
import { issuerFor } from '@/integrations/issuer';
import { clearHolderCookie, getHolder, issuerState } from '../account';
import { formGuard } from '../form-guard';
import { queueEmail } from '../mail';
import type { FormState } from '@/components/client';

const SENT = 'If that address can sign in, a link is on its way. It works once, for 20 minutes.';
/** Ask for a sign-in link. The answer is the same for every address, so nobody learns who has an account. */
export async function requestLinkAction(_: FormState, fd: FormData): Promise<FormState> {
  const bad = await formGuard(fd);
  if (bad) return { error: bad };
  const token = randomToken(32);
  try {
    const r = await call<{ send: boolean; email?: string }>('ch_login_start', { p_email: String(fd.get('email') ?? ''), p_token_hash: sha256hex(token), p_ip_key: await ipHash() });
    if (r.send && r.email) await queueEmail('cardholder_magic_link', r.email, { link: `${env.origin()}/account/verify?t=${token}` });
  } catch (e) { return { error: dbMessage(e) }; }
  return { ok: SENT };
}
async function need() { const h = await getHolder(); if (!h) redirect('/account/sign-in'); return h; }
const done = (ok: string): FormState => { revalidatePath('/account'); return { ok }; };

export async function acceptTermsAction(): Promise<void> { const h = await need(); await call('ch_terms_accept', { p_sid: h.sid }); revalidatePath('/account'); }
export async function supportAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need();
  try { await call('ch_support_send', { p_sid: h.sid, p_body: String(fd.get('body') ?? '') }); } catch (e) { return { error: dbMessage(e) }; }
  return done('Sent. A person will reply here and by email.');
}
/** Freeze or unfreeze, at the issuer. The card reference comes from the issuer's answer for this person, never the form. */
export async function freezeAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need(), st = await issuerState(), issuer = issuerFor(st.mode, st.fake_down);
  if (!issuer) return { error: 'Card controls are not available right now.' };
  try {
    const card = await issuer.cardFor(h.email);
    if (!card) return { error: 'We could not find your card.' };
    await issuer.setFrozen(card.ref, fd.get('freeze') === 'true');
  } catch { return { error: 'The card service did not answer. Nothing changed. Try again in a minute.' }; }
  return done(fd.get('freeze') === 'true' ? 'Your card is frozen. Payments are refused until you unfreeze it.' : 'Your card works again.');
}
export async function deleteRequestAction(): Promise<void> { const h = await need(); await call('ch_delete_request', { p_sid: h.sid }); revalidatePath('/account'); }
export async function accountSignOutAction(): Promise<void> {
  const h = await getHolder();
  if (h) await call('ch_sign_out', { p_sid: h.sid });
  await clearHolderCookie();
  redirect('/account/sign-in');
}
