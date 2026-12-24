'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { call, dbMessage } from '@/lib/db/repo';
import { checkAssertion, readRegistration, type NewPasskey, type PasskeyAnswer } from '@/lib/auth/webauthn';
import { getSession, ipHash, safeNext } from '@/lib/server/session';
import { clientSeen, getHolder, setHolderCookie } from '../account';
import { prove, words } from '../account-security';
import { createOptions, newChallenge, rp, type Begun, type CreateOptions } from '../passkeys';
import type { FormState } from '@/components/client';

// Passkeys: for a cardholder a way to sign in, for the team a way to pass the second step after the password. The browser
// signs our challenge, the server checks the signature here, the database checks the challenge, the person and the counter.
type Ask = { ok: true; challenge: string; rpId: string; allow?: string[] } | { ok: false; error: string };
type Create = { ok: true; options: CreateOptions } | { ok: false; error: string };
type Done = { ok: true; to?: string } | { ok: false; error: string };
const NO = 'That passkey did not work. Use another way to sign in.';
const text = (v: unknown, max: number): v is string => typeof v === 'string' && v.length > 0 && v.length <= max;
const answerOk = (a: PasskeyAnswer) => !!a && text(a.id, 1400) && text(a.clientDataJSON, 4000) && text(a.authenticatorData, 4000) && text(a.signature, 2000);
const newOk = (a: NewPasskey) => !!a && text(a.id, 1400) && text(a.clientDataJSON, 4000) && text(a.attestationObject, 20000);

export async function passkeyAsk(): Promise<Ask> {
  const { challenge, hash } = newChallenge();
  const ok = await call<boolean>('passkey_start', { p_hash: hash, p_ip_key: await ipHash() }).catch(() => false);
  return ok ? { ok: true, challenge, rpId: rp().id } : { ok: false, error: 'Passkeys are not available right now. Use the email link.' };
}
export async function passkeySignIn(a: PasskeyAnswer): Promise<Done> {
  if (!answerOk(a)) return { ok: false, error: NO };
  const k = await call<{ key: string; alg: number } | null>('passkey_key', { p_id: a.id }).catch(() => null), r = k ? checkAssertion(a, k, rp()) : null;
  const sid = r ? await call<string | null>('ch_passkey_finish', { p_hash: r.challengeHash, p_id: a.id, p_count: r.count }).catch(() => null) : null;
  if (!sid) return { ok: false, error: NO };
  await setHolderCookie(sid);
  return { ok: true, to: '/account' };
}
async function holderOrOut() { const h = await getHolder(); if (!h) redirect('/account/sign-in'); return h; }
export async function passkeyNew(fd: FormData): Promise<Create> {
  const h = await holderOrOut();
  if (h.view_as) return { ok: false, error: 'This is a read-only view. Nothing was changed.' };
  try {
    await prove(h, { pin: String(fd.get('pin') ?? ''), password: String(fd.get('current') ?? '') });
    const { challenge, hash } = newChallenge();
    return { ok: true, options: createOptions(challenge, await call<Begun>('ch_passkey_begin', { p_sid: h.sid, p_hash: hash })) };
  } catch (e) { return { ok: false, error: words(e) }; }
}
export async function passkeyAdd(a: NewPasskey): Promise<Done> {
  const h = await holderOrOut();
  if (!newOk(a)) return { ok: false, error: 'That passkey could not be read. Try again.' };
  let r: ReturnType<typeof readRegistration>;
  try { r = readRegistration(a, rp()); } catch { return { ok: false, error: 'That passkey could not be read. Try again.' }; }
  try { await call('ch_passkey_add', { p_sid: h.sid, p_hash: r.challengeHash, p: { id: r.id, key: r.key, alg: r.alg, count: r.count, name: (await clientSeen()).device } }); } catch (e) { return { ok: false, error: dbMessage(e) }; }
  revalidatePath('/account/security');
  return { ok: true };
}
export async function passkeyRemoveAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await holderOrOut();
  try {
    await prove(h, { pin: String(fd.get('pin') ?? ''), password: String(fd.get('current') ?? '') });
    await call('ch_passkey_remove', { p_sid: h.sid, p_id: String(fd.get('id') ?? '') });
  } catch (e) { return { error: words(e) }; }
  revalidatePath('/account/security');
  return { ok: 'Passkey removed. You can also delete it in your device settings.' };
}

// ---------------------------------------------------------------- the team
export async function staffPasskeyAsk(): Promise<Ask> {
  const s = await getSession(), { challenge, hash } = newChallenge();
  const have = s ? await call<Array<{ id: string }> | null>('staff_passkey_start', { p_sid: s.sid, p_hash: hash }).catch(() => null) : null;
  return have ? { ok: true, challenge, rpId: rp().id, allow: have.map((k) => k.id) } : { ok: false, error: 'Use the code from your authenticator app.' };
}
export async function staffPasskeyPass(a: PasskeyAnswer, next: string): Promise<Done> {
  const s = await getSession(), no = { ok: false as const, error: 'That passkey did not work. Use the code from your authenticator app.' };
  if (!s || !answerOk(a)) return no;
  const k = await call<{ key: string; alg: number } | null>('passkey_key', { p_id: a.id, p_staff_sid: s.sid }).catch(() => null), r = k ? checkAssertion(a, k, rp()) : null;
  const ok = r ? await call<boolean>('staff_passkey_pass', { p_sid: s.sid, p_hash: r.challengeHash, p_id: a.id, p_count: r.count }).catch(() => false) : false;
  return ok ? { ok: true, to: safeNext(next, '/staff') } : no;
}
async function staffOrOut() { const s = await getSession(); if (!s) redirect('/sign-in?next=/staff/passkeys'); return s; }
export async function staffPasskeyNew(): Promise<Create> {
  const s = await staffOrOut(), { challenge, hash } = newChallenge();
  try { return { ok: true, options: createOptions(challenge, await call<Begun>('staff_passkey_begin', { p_sid: s.sid, p_hash: hash })) }; } catch (e) { return { ok: false, error: dbMessage(e) }; }
}
export async function staffPasskeyAdd(a: NewPasskey): Promise<Done> {
  const s = await staffOrOut();
  if (!newOk(a)) return { ok: false, error: 'That passkey could not be read. Try again.' };
  let r: ReturnType<typeof readRegistration>;
  try { r = readRegistration(a, rp()); } catch { return { ok: false, error: 'That passkey could not be read. Try again.' }; }
  try { await call('staff_passkey_add', { p_sid: s.sid, p_hash: r.challengeHash, p: { id: r.id, key: r.key, alg: r.alg, count: r.count, name: (await clientSeen()).device } }); } catch (e) { return { ok: false, error: dbMessage(e) }; }
  revalidatePath('/staff/passkeys');
  return { ok: true };
}
export async function staffPasskeyRemoveAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await staffOrOut();
  try { await call('staff_passkey_remove', { p_sid: s.sid, p_id: String(fd.get('id') ?? '') }); } catch (e) { return { error: dbMessage(e) }; }
  revalidatePath('/staff/passkeys');
  return { ok: 'Passkey removed.' };
}
