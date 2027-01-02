import 'server-only';
import { call, dbMessage } from '@/lib/db/repo';
import { hashPassword, passwordOk, verifyPassword } from '@/lib/auth/password';
import { holderRecoveryCode } from '@/lib/auth/recovery';
import { randomToken, sha256hex } from '@/lib/crypto/enc';
import { env } from '@/lib/server/env';
import { whenToronto } from '@/lib/dates';
import { goesWith, staysWith, type MoreEmail } from '@/features/card/merge';
import { hDo, type Holder } from './account';
import { queueEmail } from './mail';

// The sign-in settings of a cardholder, written once for the website's forms and the app's routes. The person proves who
// they are first (the PIN, else the password, else a fresh sign-in); the database refuses the change without that proof.

/** A refusal in words for the person. `need` says which proof is missing. */
export class Refusal extends Error { constructor(message: string, public need?: 'pin' | 'password') { super(message); } }
export const words = (e: unknown): string => (e instanceof Refusal ? e.message : dbMessage(e));

export interface Proof { pin?: string; password?: string }
export interface ProofNeed { need: 'pin' | 'password' | 'fresh'; fresh?: boolean }
type Need = ProofNeed & { password_hash?: string };
const need = (h: Holder) => call<Need>('ch_prove_need', { p_sid: h.sid });
/** What a form has to ask for. */
export async function proofNeed(h: Holder): Promise<ProofNeed> { const n = await need(h); return { need: n.need, fresh: n.fresh }; }
export async function prove(h: Holder, p: Proof): Promise<void> {
  const n = await need(h);
  if (n.need === 'pin' && !p.pin) throw new Refusal('Enter your 6-digit PIN to continue.', 'pin');
  if (n.need === 'password' && !p.password) throw new Refusal('Enter your current password to continue.', 'password');
  if (n.need === 'fresh') return; // the database checks how old the sign-in is
  const r = await call<{ ok: boolean; error?: string }>('ch_prove', { p_sid: h.sid, p: n.need === 'pin' ? { pin: p.pin } : { pw_ok: await verifyPassword(p.password!, n.password_hash!) } });
  if (!r.ok) throw new Refusal(r.error ?? 'That did not work.', n.need);
}

/** The first PIN and the first recovery codes ask for the same proof: with a PIN the database checks it itself. */
export async function proveFirst(h: Holder, p: Proof): Promise<void> { if ((await need(h)).need === 'password') await prove(h, p); }

export async function setPassword(h: Holder, pw: string, again: string, p: Proof): Promise<string> {
  if (!passwordOk(pw)) throw new Refusal('Use 12 characters or more.');
  if (pw !== again) throw new Refusal('The two passwords are not the same.');
  await prove(h, p);
  const r = await call<{ email: string | null; changed: boolean }>('ch_password_set', { p_sid: h.sid, p_hash: await hashPassword(pw) });
  if (r.email) await queueEmail('cardholder_security_notice', r.email, { what: r.changed ? 'The password of your account was changed.' : 'A password was set on your account.' });
  return 'Password saved. Other devices were signed out.';
}
export async function removePassword(h: Holder, p: Proof): Promise<string> {
  await prove(h, p);
  await call('ch_password_remove', { p_sid: h.sid });
  if (h.email) await queueEmail('cardholder_security_notice', h.email, { what: 'The password of your account was removed. The email link still signs you in.' });
  return 'Password removed. Sign in with the email link.';
}

/** The second account of the same person: proved from both, the second time with the code the first one showed. */
export async function confirmMerge(h: Holder, id: string, code: string, p: Proof): Promise<{ say: string; code?: string }> {
  await prove(h, p);
  const r = await call<{ ok: boolean; say?: string; code?: string; error?: string }>('ch_merge_confirm', { p_sid: h.sid, p_id: id, p_code: code || null });
  if (!r.ok) throw new Refusal(r.error ?? 'That did not work.');
  return { say: r.say ?? 'Confirmed.', ...(r.code ? { code: r.code } : {}) };
}
export const refuseMerge = async (h: Holder, id: string): Promise<string> => (await call<{ say: string }>('ch_merge_refuse', { p_sid: h.sid, p_id: id })).say;

/** An address that came with a joined account signs in no more. Both addresses are told. */
export async function removeEmail(h: Holder, email: string, p: Proof): Promise<string> {
  await prove(h, p);
  const r = await call<MoreEmail & { hours: number }>('ch_email_remove', { p_sid: h.sid, p_email: email }), mask = (e: string) => e.replace(/^(.).*(@.*)$/, '$1***$2');
  const gone = goesWith(r), what = `The address ${mask(r.email)} no longer signs in to your account.${gone ? ` Removed with it: ${gone}.` : ''} Every other device was signed out.`;
  await queueEmail('cardholder_security_notice', r.email, { what, gone: 'yes' });
  // only the address that stays hears what still signs in
  if (r.left.email) await queueEmail('cardholder_security_notice', r.left.email, { what: `${what} You still sign in with ${staysWith({ ...r, left: { ...r.left, email: mask(r.left.email) } })}.` });
  return `${r.email} no longer signs in here.${gone ? ` Removed with it: ${gone}.` : ''} You still sign in with ${staysWith(r)}. Every other device was signed out${r.hours ? `, and money actions wait ${r.hours} hours` : ''}.`;
}

export async function startEmailChange(h: Holder, email: string, p: Proof): Promise<string> {
  await prove(h, p);
  const token = randomToken(32);
  const r = await call<{ old: string | null; new: string; hours: number }>('ch_email_change_start', { p_sid: h.sid, p_new: email, p_token_hash: sha256hex(token) });
  await queueEmail('cardholder_email_change', r.new, { link: `${env.origin()}/account/email?t=${token}` });
  if (r.old) await queueEmail('cardholder_security_notice', r.old, { what: 'A change of the email address of your account was asked for. It only starts when the link sent to the new address is opened.' });
  return `We sent a link to the new address. Open it within an hour.${r.hours ? ` The change then waits ${r.hours} hours, and your old address can stop it.` : ''}`;
}
/** The link sent to the new address was confirmed. The old address gets the link that stops the change. */
export async function finishEmailChange(token: string): Promise<{ ok: boolean; waiting?: boolean }> {
  const stop = randomToken(32);
  const r = await call<{ ok: boolean; waiting?: boolean; at?: string; old?: string | null; new?: string }>('ch_email_change_finish', { p_token_hash: sha256hex(token), p_cancel_hash: sha256hex(stop) });
  if (r.ok && r.waiting && r.old && r.new) await queueEmail('cardholder_email_hold', r.old, { to: r.new.replace(/^(.).*(@.*)$/, '$1***$2'), when: `${whenToronto(r.at)}, Toronto time`, link: `${env.origin()}/account/email?stop=${stop}` });
  return r;
}

/** Forgotten PIN: a link to the account's own address, used while signed in. */
export async function startPinReset(h: Holder): Promise<string> {
  const token = randomToken(32);
  const r = await hDo<{ email: string; say: string }>(h, 'pin_reset_start', { token_hash: sha256hex(token) });
  await queueEmail('cardholder_pin_reset', r.email, { link: `${env.origin()}/account/security/pin?t=${token}` });
  return r.say;
}
export async function finishPinReset(h: Holder, p: { token?: string; code?: string; pin: string }): Promise<string> {
  if (!/^\d{6}$/.test(p.pin)) throw new Refusal('Choose 6 digits.');
  let how: Record<string, string>;
  if (p.token) how = { token_hash: sha256hex(p.token) };
  else {
    const code = holderRecoveryCode(p.code ?? '');
    if (!code) throw new Refusal('Check the recovery code. It looks like ab12c-34de5-67f89-0ab12.');
    how = { recovery_hash: sha256hex(code) };
  }
  const r = await hDo<{ ok: boolean; error?: string; say?: string }>(h, 'pin_reset_finish', { ...how, new_pin: p.pin });
  if (!r.ok) throw new Refusal(r.error ?? 'That did not work.');
  return r.say ?? 'Your new PIN is set.';
}
