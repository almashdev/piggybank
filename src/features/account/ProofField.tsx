import type { ProofNeed } from '@/server/account-security';

/** What a sign-in setting asks for before it changes: the PIN, else the current password, else a fresh sign-in. */
export function ProofField({ n, id, first }: { n: ProofNeed; id: string; first?: boolean }) {
  if (n.need === 'pin') return <div className="field"><label className="label" htmlFor={id}>Your 6-digit PIN</label><input className="input" id={id} name="pin" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="off" required /></div>;
  if (n.need === 'password') return <div className="field"><label className="label" htmlFor={id}>Your current password</label><input className="input" id={id} name="current" type="password" autoComplete="current-password" maxLength={200} required /></div>;
  return n.fresh ? null : <p className="hint">{first ? 'For your safety this needs a sign-in of the last 15 minutes: sign out and sign in again first.' : 'To change this, sign out and sign in again first, or set a PIN on the Security page.'}</p>;
}
