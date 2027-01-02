'use server';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { revalidatePath } from 'next/cache';
import { call, dbMessage } from '@/lib/db/repo';
import { randomToken, sha256hex } from '@/lib/crypto/enc';
import { burnPasswordCheck, verifyPassword } from '@/lib/auth/password';
import { botLink } from '@/integrations/telegram';
import { env } from '@/lib/server/env';
import { ipHash } from '@/lib/server/session';
import { accountOptions, afterSignIn, clearHolderCookie, clientSeen, getHolder, knownDevice, LINK_COOKIE, setHolderCookie, tgCode, TG_BROWSER, TG_TOKEN } from '../account';
import { confirmMerge, finishPinReset, prove, refuseMerge, removeEmail, removePassword, setPassword, startEmailChange, startPinReset, words, type Proof } from '../account-security';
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
    const r = await call<{ send: boolean; email?: string; error?: string }>('ch_login_start', { p_email: String(fd.get('email') ?? ''), p_token_hash: sha256hex(token), p_ip_key: await ipHash(), p_via: 'web', p_known: await knownDevice() });
    if (r.error) return { error: 'We are very busy right now. Try again in a few minutes.' };
    if (r.send && r.email) await queueEmail('cardholder_magic_link', r.email, { link: `${env.origin()}/account/verify?t=${token}` });
  } catch (e) { return { error: dbMessage(e) }; }
  // whatever the address, this browser keeps the mark of the link it asked for (sign-in-links.ts reads it)
  (await cookies()).set(LINK_COOKIE, sha256hex(token), { httpOnly: true, secure: env.secureCookie(), sameSite: 'lax', path: '/account', maxAge: 1200 });
  return { ok: SENT };
}
async function need() { const h = await getHolder(); if (!h) redirect('/account/sign-in'); return h; }

export async function acceptTermsAction(): Promise<void> { const h = await need(); await call('ch_terms_accept', { p_sid: h.sid }); revalidatePath('/account'); }
/** Ask for the deletion: only with the word DELETE typed, so nobody starts it by a slip. */
export async function deleteRequestAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need();
  if (String(fd.get('confirm') ?? '').trim().toUpperCase() !== 'DELETE') return { error: 'Type DELETE in the box to confirm.' };
  try { await call('ch_delete_request', { p_sid: h.sid }); } catch (e) { return { error: dbMessage(e) }; }
  revalidatePath('/account/delete');
  return { ok: 'We have your request. You can stop it on this page until the day comes.' };
}
export async function deleteCancelAction(): Promise<FormState> {
  const h = await need();
  let stopped = false;
  try { stopped = await call<boolean>('ch_delete_cancel', { p_sid: h.sid }); } catch (e) { return { error: dbMessage(e) }; }
  revalidatePath('/account/delete');
  return stopped ? { ok: 'Stopped. Your account stays open.' } : { error: 'There is no deletion to stop.' };
}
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
  redirect(await afterSignIn());
}
const S = '/account/settings';
const doneAt = (path: string, ok: string): FormState => { revalidatePath(path); return { ok }; };
const proofOf = (fd: FormData): Proof => ({ pin: String(fd.get('pin') ?? ''), password: String(fd.get('current') ?? '') });
export async function setPasswordAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need();
  try { return doneAt(S, await setPassword(h, String(fd.get('password') ?? ''), String(fd.get('confirm') ?? ''), proofOf(fd))); } catch (e) { return { error: words(e) }; }
}
export async function removePasswordAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need();
  try { return doneAt(S, await removePassword(h, proofOf(fd))); } catch (e) { return { error: words(e) }; }
}
export async function emailChangeAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need();
  try { return doneAt(S, await startEmailChange(h, String(fd.get('email') ?? ''), proofOf(fd))); } catch (e) { return { error: words(e) }; }
}
/** The code stays on the page: nothing is loaded again until the second account confirms. */
export async function mergeConfirmAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need();
  try { const r = await confirmMerge(h, String(fd.get('id') ?? ''), String(fd.get('code') ?? ''), proofOf(fd)); return r.code ? { ok: r.say, secret: r.code } : doneAt('/account/security', r.say); } catch (e) { return { error: words(e) }; }
}
export async function mergeRefuseAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need();
  try { return doneAt('/account/security', await refuseMerge(h, String(fd.get('id') ?? ''))); } catch (e) { return { error: words(e) }; }
}
export async function emailRemoveAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need();
  try { return doneAt('/account/security', await removeEmail(h, String(fd.get('email') ?? ''), proofOf(fd))); } catch (e) { return { error: words(e) }; }
}
// ---------------------------------------------------------------- a forgotten PIN
export async function pinResetStartAction(): Promise<FormState> {
  const h = await need();
  try { return { ok: await startPinReset(h) }; } catch (e) { return { error: words(e) }; }
}
export async function pinResetFinishAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need(), pin = String(fd.get('new_pin') ?? '');
  if (pin !== String(fd.get('again') ?? '')) return { error: 'The two PINs are not the same.' };
  try { return doneAt('/account/security', await finishPinReset(h, { token: String(fd.get('t') ?? ''), code: String(fd.get('code') ?? ''), pin })); } catch (e) { return { error: words(e) }; }
}
// ---------------------------------------------------------------- Telegram: connect, then sign in through the bot
const tgCookie = () => ({ httpOnly: true, secure: env.secureCookie(), sameSite: 'lax' as const, path: '/account', maxAge: 600 });
export async function tgLinkAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need(), o = await accountOptions(), token = randomToken(24);
  if (!o.telegram || !o.bot) return { error: 'Telegram is not available right now.' };
  try { await prove(h, proofOf(fd)); await call('ch_tg_link_start', { p_sid: h.sid, p_token_hash: sha256hex(token) }); } catch (e) { return { error: words(e) }; }
  redirect(botLink(o.bot, `link_${token}`));
}
export async function tgUnlinkAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need();
  try { if (h.email) await prove(h, proofOf(fd)); await call('ch_tg_unlink', { p_sid: h.sid }); } catch (e) { return { error: words(e) }; }
  return doneAt(S, 'Telegram disconnected.');
}
export async function tgLoginStartAction(): Promise<void> {
  const token = randomToken(24), secret = randomToken(32), c = await clientSeen();
  try { await call('ch_tg_login_start', { p_token_hash: sha256hex(token), p_browser_hash: sha256hex(secret), p_code: tgCode(secret), p_ip_key: await ipHash(), p_device: c.device, p_place: c.place }); }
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
  if (!sid) return { error: 'Not confirmed yet. Open the bot, press Start, tap your number, then press Continue.' };
  await setHolderCookie(sid);
  jar.set(TG_BROWSER, '', { ...tgCookie(), maxAge: 0 });
  jar.set(TG_TOKEN, '', { ...tgCookie(), maxAge: 0 });
  redirect(await afterSignIn());
}

const TOPICS = ['card', 'concierge', 'support', 'account', 'transactions', 'funding', 'rewards', 'cases', 'news'] as const;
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
