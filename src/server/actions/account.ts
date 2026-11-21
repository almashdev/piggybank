'use server';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { call, dbMessage } from '@/lib/db/repo';
import { randomToken, sha256hex } from '@/lib/crypto/enc';
import { burnPasswordCheck, hashPassword, passwordOk, verifyPassword } from '@/lib/auth/password';
import { botLink } from '@/integrations/telegram';
import { env } from '@/lib/server/env';
import { ipHash } from '@/lib/server/session';
import { issuerFor } from '@/integrations/issuer';
import { accountOptions, clearHolderCookie, getHolder, issuerState, setHolderCookie, tgCode, TG_BROWSER, TG_TOKEN } from '../account';
import { formGuard } from '../form-guard';
import { queueEmail } from '../mail';
import { refAttach } from '../referral';
import type { FormState } from '@/components/client';

const SENT = 'If that address can sign in, a link is on its way. It works once, for 20 minutes.';
/** Ask for a sign-in link. The answer is the same for every address, so nobody learns who has an account. */
export async function requestLinkAction(_: FormState, fd: FormData): Promise<FormState> {
  const bad = await formGuard(fd);
  if (bad) return { error: bad };
  const token = randomToken(32);
  try {
    const r = await call<{ send: boolean; email?: string }>('ch_login_start', { p_email: String(fd.get('email') ?? ''), p_token_hash: sha256hex(token), p_ip_key: await ipHash() });
    if (r.send && r.email) await refAttach('account', r.email);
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
    const card = await issuer.cardFor(h.email, h.issuer_ref);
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

// ---------------------------------------------------------------- password (optional; the email link always works)
const NO_MATCH = 'That email and password do not match. You can always sign in with the email link.';
export async function passwordSignInAction(_: FormState, fd: FormData): Promise<FormState> {
  const bad = await formGuard(fd);
  if (bad) return { error: bad };
  const pw = String(fd.get('password') ?? '');
  let sid: string | null = null;
  try {
    const r = await call<{ error?: string; id?: string | null; password_hash?: string }>('ch_pw_start', { p_email: String(fd.get('email') ?? ''), p_ip_key: await ipHash() });
    if (r.error === 'rate_limited') return { error: 'Too many tries. Wait an hour, or use the email link.' };
    if (r.error) return { error: 'Password sign-in is not available right now. Use the email link.' };
    // an unknown address costs the same time as a known one, and gets the same answer
    if (!r.id || !r.password_hash) { await burnPasswordCheck(pw); return { error: NO_MATCH }; }
    sid = await call<string | null>('ch_pw_finish', { p_id: r.id, p_ok: await verifyPassword(pw, r.password_hash) });
  } catch (e) { return { error: dbMessage(e) }; }
  if (!sid) return { error: NO_MATCH };
  await setHolderCookie(sid);
  redirect('/account');
}
const S = '/account/settings';
const doneAt = (path: string, ok: string): FormState => { revalidatePath(path); return { ok }; };
export async function setPasswordAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need(), pw = String(fd.get('password') ?? '');
  if (!passwordOk(pw)) return { error: 'Use 12 characters or more.' };
  if (pw !== String(fd.get('confirm') ?? '')) return { error: 'The two passwords are not the same.' };
  try {
    const r = await call<{ email: string; changed: boolean }>('ch_password_set', { p_sid: h.sid, p_hash: await hashPassword(pw) });
    await queueEmail('cardholder_security_notice', r.email, { what: r.changed ? 'The password of your account was changed.' : 'A password was set on your account.' });
  } catch (e) { return { error: dbMessage(e) }; }
  return doneAt(S, 'Password saved. Other devices were signed out.');
}
export async function removePasswordAction(): Promise<FormState> {
  const h = await need();
  try { await call('ch_password_remove', { p_sid: h.sid }); await queueEmail('cardholder_security_notice', h.email, { what: 'The password of your account was removed. The email link still signs you in.' }); } catch (e) { return { error: dbMessage(e) }; }
  return doneAt(S, 'Password removed. Sign in with the email link.');
}
// ---------------------------------------------------------------- change of email
export async function emailChangeAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need(), token = randomToken(32);
  try {
    const r = await call<{ old: string; new: string }>('ch_email_change_start', { p_sid: h.sid, p_new: String(fd.get('email') ?? ''), p_token_hash: sha256hex(token) });
    await queueEmail('cardholder_email_change', r.new, { link: `${env.origin()}/account/email?t=${token}` });
    await queueEmail('cardholder_security_notice', r.old, { what: 'A change of the email address of your account was asked for. It only happens when the link sent to the new address is opened.' });
  } catch (e) { return { error: dbMessage(e) }; }
  return doneAt(S, 'We sent a link to the new address. Open it within an hour to finish. Until then nothing changes.');
}
// ---------------------------------------------------------------- Telegram: connect, then sign in through the bot
const tgCookie = () => ({ httpOnly: true, secure: env.secureCookie(), sameSite: 'lax' as const, path: '/account', maxAge: 600 });
export async function tgLinkAction(): Promise<void> {
  const h = await need(), o = await accountOptions(), token = randomToken(24);
  if (!o.telegram || !o.bot) redirect(S);
  try { await call('ch_tg_link_start', { p_sid: h.sid, p_token_hash: sha256hex(token) }); } catch { redirect(`${S}?tg=wait`); }
  redirect(botLink(o.bot, `link_${token}`));
}
export async function tgUnlinkAction(): Promise<FormState> {
  const h = await need();
  try { await call('ch_tg_unlink', { p_sid: h.sid }); } catch (e) { return { error: dbMessage(e) }; }
  return doneAt(S, 'Telegram disconnected.');
}
export async function tgLoginStartAction(): Promise<void> {
  const token = randomToken(24), secret = randomToken(32);
  try { await call('ch_tg_login_start', { p_token_hash: sha256hex(token), p_browser_hash: sha256hex(secret), p_code: tgCode(secret), p_ip_key: await ipHash() }); }
  catch { redirect('/account/sign-in?tg=wait'); }
  const jar = await cookies();
  jar.set(TG_BROWSER, secret, tgCookie());
  jar.set(TG_TOKEN, token, tgCookie());
  redirect('/account/sign-in/telegram');
}
export async function tgLoginFinishAction(): Promise<FormState> {
  const jar = await cookies(), secret = jar.get(TG_BROWSER)?.value ?? '';
  if (!/^[A-Za-z0-9_-]{30,80}$/.test(secret)) return { error: 'This sign-in has run out. Start again.' };
  let sid: string | null = null;
  try { sid = await call<string | null>('ch_tg_login_finish', { p_browser_hash: sha256hex(secret) }); } catch (e) { return { error: dbMessage(e) }; }
  if (!sid) return { error: 'Not confirmed yet. Open the bot, press Start, send the code, then press Continue.' };
  await setHolderCookie(sid);
  jar.set(TG_BROWSER, '', { ...tgCookie(), maxAge: 0 });
  jar.set(TG_TOKEN, '', { ...tgCookie(), maxAge: 0 });
  redirect('/account');
}

const TOPICS = ['card', 'concierge', 'support', 'account'] as const;
const CHANNELS = ['email', 'push', 'telegram'] as const;
/** The cardholder's notification choices: a switch for each topic and channel, quiet hours, instant, daily or weekly. Locked notices ignore them. */
export async function notifySaveAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need();
  if (h.view_as) return { error: 'This is a read-only view.' };
  const prefs: Record<string, boolean> = {};
  for (const t of TOPICS) for (const c of CHANNELS) prefs[`${t}.${c}`] = fd.get(`${t}.${c}`) === 'on';
  try {
    await call('ch_notify_set', { p_sid: h.sid, p: { frequency: String(fd.get('frequency') ?? 'instant'), quiet_from: String(fd.get('quiet_from') ?? ''), quiet_to: String(fd.get('quiet_to') ?? ''), prefs } });
  } catch (e) { return { error: dbMessage(e) }; }
  revalidatePath('/account/settings');
  return { ok: 'Saved. Security, price and payment notices always reach you.' };
}
