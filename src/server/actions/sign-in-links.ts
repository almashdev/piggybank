'use server';
import { redirect } from 'next/navigation';
import { cookies } from 'next/headers';
import { call } from '@/lib/db/repo';
import { sha256hex } from '@/lib/crypto/enc';
import { afterSignIn, getHolder, LINK_COOKIE, setHolderCookie } from '../account';
import { finishEmailChange } from '../account-security';
import { accountPath } from '@/features/card/links';
import { refAttach } from '../referral';
import type { FormState } from '@/components/client';

// The buttons behind the links we send (REQ-076, H5). Opening a link changes nothing: a mail scanner, a chat preview or a
// page somebody else built can open it. Only the button on our page uses the link up.
const tokenOf = (fd: FormData) => { const t = String(fd.get('t') ?? ''); return /^[A-Za-z0-9_-]{20,80}$/.test(t) ? t : null; };

export async function signInLinkAction(_: FormState, fd: FormData): Promise<FormState> {
  const t = tokenOf(fd), jar = await cookies();
  if (!t) redirect('/account/sign-in?link=bad');
  if (jar.get(LINK_COOKIE)?.value !== sha256hex(t) && fd.get('mine') !== 'on') return { error: 'Tick the box if you asked for this link yourself.' };
  const sid = await call<string | null>('ch_login_finish', { p_token_hash: sha256hex(t) }).catch(() => null);
  if (!sid) redirect('/account/sign-in?link=bad');
  await setHolderCookie(sid);
  jar.set(LINK_COOKIE, '', { path: '/account', maxAge: 0 });
  // the address is proven now: a new account is tied to the partner whose link this browser came through (never at
  // the request for a link, which anyone can make for any address)
  const h = await call<{ email?: string } | null>('ch_session', { p_sid: sid }).catch(() => null);
  if (h?.email) await refAttach('account', h.email);
  redirect(await afterSignIn());
}
export async function botLinkAction(_: FormState, fd: FormData): Promise<FormState> {
  const t = tokenOf(fd);
  const r = t ? await call<{ sid: string; next: string } | null>('ch_tg_web_login', { p_token_hash: sha256hex(t) }).catch(() => null) : null;
  const page = accountPath(fd.get('to'));
  if (!r) redirect(`/account/sign-in?link=bad${page === '/account' ? '' : `&next=${encodeURIComponent(page)}`}`);
  await setHolderCookie(r.sid);
  redirect(page === '/account' ? accountPath(r.next) : page);
}
export async function emailConfirmAction(_: FormState, fd: FormData): Promise<FormState> {
  const t = tokenOf(fd), r = t ? await finishEmailChange(t).catch(() => ({ ok: false, waiting: false })) : { ok: false, waiting: false };
  if (r.ok && (await getHolder())) redirect('/account/security');
  redirect(`/account/sign-in?email=${!r.ok ? 'bad' : r.waiting ? 'waiting' : 'changed'}`);
}
export async function emailStopAction(_: FormState, fd: FormData): Promise<FormState> {
  const t = tokenOf(fd), r = t ? await call<{ ok: boolean }>('ch_email_change_stop', { p_cancel_hash: sha256hex(t) }).catch(() => ({ ok: false })) : { ok: false };
  redirect(`/account/sign-in?email=${r.ok ? 'stopped' : 'bad'}`);
}
