'use server';
import { redirect } from 'next/navigation';
import QRCode from 'qrcode-generator';
import { call } from '@/lib/db/repo';
import { burnPasswordCheck, verifyPassword } from '@/lib/auth/password';
import { acceptedStep, newSecret, otpauthUri } from '@almash/kit/src/auth/totp.ts';
import { hashRecovery, newRecoveryCodes } from '@/lib/auth/recovery';
import { open, seal } from '@/lib/crypto/enc';
import { env } from '@/lib/server/env';
import { clearSessionCookie, getSession, ipHash, safeNext, setSessionCookie, userAgent } from '@/lib/server/session';

// ported from the platform hub sign-in: password, then the second step, always. Messages never say whether an email exists.
export type FormState = { error?: string; setup?: { secret: string; qr: string }; codes?: string[]; next?: string } | null;
const GENERIC = 'That email and password do not match, or the account is locked. Try again in 15 minutes if it keeps failing.';
const LOCKED = 'Too many wrong codes. The second step is locked for a while. Try again later.';
const sealTotp = (secret: string, staffId: string) => seal(env.keyEnc(), secret, `totp:${staffId}`).toString('base64');
const openTotp = (sealedB64: string, staffId: string) => open(env.keyEnc(), Buffer.from(sealedB64, 'base64'), `totp:${staffId}`).toString();

export async function signInAction(_: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get('email') ?? '').trim().toLowerCase().slice(0, 200);
  const pw = String(fd.get('password') ?? '').slice(0, 200);
  const next = safeNext(String(fd.get('next') ?? ''), '/staff');
  if (!email || !pw) return { error: 'Enter your email and password.' };
  const ip = await ipHash();
  const start = await call<{ error?: string; staff_id: string | null; password_hash?: string }>('signin_start', { p_email: email, p_ip_hash: ip });
  if (start.error === 'rate_limited') return { error: 'Too many attempts from this connection. Try again within the hour.' };
  if (!start.staff_id || !start.password_hash) { await burnPasswordCheck(pw); return { error: GENERIC }; }
  const good = await verifyPassword(pw, start.password_hash);
  const r = await call<{ ok: boolean; sid?: string }>('signin_finish', { p_staff: start.staff_id, p_ok: good, p_ip_hash: ip, p_user_agent: await userAgent() });
  if (!r.ok || !r.sid) return { error: GENERIC };
  await setSessionCookie(r.sid);
  redirect(`/sign-in/second-factor?next=${encodeURIComponent(next)}`);
}

/** Enrolment step 1: a new secret, shown as a QR code and as text. */
export async function startEnrolAction(_: FormState, fd: FormData): Promise<FormState> {
  const s = await getSession();
  if (!s) redirect('/sign-in');
  if (s.enrolled) return { error: 'Your authenticator is already set up.' };
  const secret = newSecret();
  if (!(await call<boolean>('totp_enrol_secret', { p_sid: s.sid, p_secret_enc: sealTotp(secret, s.staff_id) }))) return { error: 'Could not start the setup. Sign in again.' };
  const qr = QRCode(0, 'M'); qr.addData(otpauthUri(secret, s.email, 'PiggyBank')); qr.make();
  return { setup: { secret, qr: qr.createSvgTag({ cellSize: 4, margin: 2, scalable: true }) }, next: safeNext(String(fd.get('next') ?? ''), '/staff') };
}

async function checkCode(code: string): Promise<{ ok: boolean; error?: string; sid?: string; step?: number }> {
  const s = await getSession();
  if (!s) return { ok: false, error: 'Your sign-in has ended. Start again.' };
  const m = await call<{ secret_enc: string | null } | null>('totp_material', { p_sid: s.sid });
  if (!m?.secret_enc) return { ok: false, error: 'Set up your authenticator first.' };
  const step = acceptedStep(openTotp(m.secret_enc, s.staff_id), code);
  return step === null ? { ok: false, sid: s.sid } : { ok: true, sid: s.sid, step };
}

/** Enrolment step 2: the first right code confirms the secret; the ten recovery codes are shown once. */
export async function confirmEnrolAction(prev: FormState, fd: FormData): Promise<FormState> {
  const c = await checkCode(String(fd.get('code') ?? ''));
  if (!c.ok) {
    if (c.sid) { const f = await call<{ ended: boolean }>('totp_fail', { p_sid: c.sid }); if (f.ended) { await clearSessionCookie(); return { error: 'Too many wrong codes. Sign in again.' }; } }
    return { ...prev, error: c.error ?? 'That code is not right. Check the time on your phone and try the newest code.' };
  }
  const codes = newRecoveryCodes();
  const r = await call<{ ok: boolean; error?: string }>('totp_pass', { p_sid: c.sid!, p_step: c.step!, p_recovery_hashes: codes.map(hashRecovery) });
  if (!r.ok) return { ...prev, error: r.error === 'reused' ? 'That code was already used. Wait for the next one.' : r.error === 'locked' ? LOCKED : 'Could not confirm. Try again.' };
  return { codes, next: safeNext(String(fd.get('next') ?? ''), '/staff') };
}

/** Every sign-in after enrolment: a code from the app, or a recovery code. */
export async function verifyCodeAction(_: FormState, fd: FormData): Promise<FormState> {
  const next = safeNext(String(fd.get('next') ?? ''), '/staff');
  const raw = String(fd.get('code') ?? '').trim();
  const s = await getSession();
  if (!s) return { error: 'Your sign-in has ended. Start again.' };
  if (/[a-z]/i.test(raw)) {
    const r = await call<{ ok: boolean; error?: string }>('recovery_use', { p_sid: s.sid, p_code_hash: hashRecovery(raw) });
    if (!r.ok) return { error: r.error === 'locked' ? LOCKED : 'That recovery code is not valid or was already used.' };
    redirect(next);
  }
  const c = await checkCode(raw);
  if (!c.ok) {
    const f = await call<{ ended: boolean }>('totp_fail', { p_sid: s.sid });
    if (f.ended) { await clearSessionCookie(); redirect('/sign-in?ended=1'); }
    return { error: c.error ?? 'That code is not right. Try the newest code from your app.' };
  }
  const r = await call<{ ok: boolean; error?: string }>('totp_pass', { p_sid: s.sid, p_step: c.step!, p_recovery_hashes: null });
  if (!r.ok) return { error: r.error === 'reused' ? 'That code was already used. Wait for the next one.' : r.error === 'locked' ? LOCKED : 'Could not confirm. Try again.' };
  redirect(next);
}

export async function signOutAction(): Promise<void> {
  const s = await getSession();
  if (s) await call('signout', { p_sid: s.sid });
  await clearSessionCookie();
  redirect('/sign-in');
}
