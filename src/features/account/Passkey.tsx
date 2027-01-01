'use client';
import { useRef, useState, type ReactNode } from 'react';
import { isoDay } from '@almash/kit/time';
import { ActionForm } from '@/components/client';
import { passkeyAdd, passkeyAsk, passkeyNew, passkeyRemoveAction, passkeySignIn, staffPasskeyAdd, staffPasskeyAsk, staffPasskeyNew, staffPasskeyPass } from '@/server/actions/passkeys';

export interface PasskeyRow { id: string; name: string; created_at: string; last_used_at: string | null }
const bytes = (s: string): Uint8Array<ArrayBuffer> => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const b64u = (b: ArrayBuffer) => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const STOPPED = 'Nothing was done: the passkey window was closed or this device cannot use passkeys.';
type Ask = Awaited<ReturnType<typeof passkeyAsk>>;
type Create = Awaited<ReturnType<typeof passkeyNew>>;
type Done = { ok: true; to?: string } | { ok: false; error: string };

async function answer(ask: Ask, send: (a: { id: string; clientDataJSON: string; authenticatorData: string; signature: string }) => Promise<Done>): Promise<Done> {
  if (!ask.ok) return ask;
  const c = (await navigator.credentials.get({ publicKey: { challenge: bytes(ask.challenge), rpId: ask.rpId, userVerification: 'required', timeout: 120_000, allowCredentials: (ask.allow ?? []).map((id) => ({ type: 'public-key' as const, id: bytes(id) })) } })) as PublicKeyCredential | null;
  if (!c) return { ok: false, error: STOPPED };
  const r = c.response as AuthenticatorAssertionResponse;
  return send({ id: c.id, clientDataJSON: b64u(r.clientDataJSON), authenticatorData: b64u(r.authenticatorData), signature: b64u(r.signature) });
}
async function create(o: Create, send: typeof passkeyAdd): Promise<Done> {
  if (!o.ok) return o;
  const x = o.options;
  const c = (await navigator.credentials.create({ publicKey: { challenge: bytes(x.challenge), rp: { id: x.rpId, name: 'PiggyBank' }, user: { id: new TextEncoder().encode(x.user), name: x.name, displayName: x.name },
    pubKeyCredParams: x.algs.map((alg) => ({ type: 'public-key' as const, alg })), attestation: 'none', timeout: 120_000, excludeCredentials: x.have.map((id) => ({ type: 'public-key' as const, id: bytes(id) })),
    authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' } } })) as PublicKeyCredential | null;
  if (!c) return { ok: false, error: STOPPED };
  const r = c.response as AuthenticatorAttestationResponse;
  return send({ id: c.id, clientDataJSON: b64u(r.clientDataJSON), attestationObject: b64u(r.attestationObject) });
}

function Tap({ label, run, said }: { label: string; run: () => Promise<Done>; said?: string }) {
  const [busy, setBusy] = useState(false), [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  return (<div className="stack">
    {msg && <p className={msg.ok ? 'ok-note' : 'alert'} role={msg.ok ? 'status' : 'alert'}>{msg.text}</p>}
    <div><button className="btn btn--sm" type="button" disabled={busy} title={busy ? 'One moment: this is still working.' : undefined} onClick={async () => {
      setBusy(true); setMsg(null);
      let r: Done;
      try { r = 'credentials' in navigator && 'PublicKeyCredential' in window ? await run() : { ok: false, error: 'This browser cannot use passkeys.' }; } catch { r = { ok: false, error: STOPPED }; }
      if (r.ok && r.to) { window.location.assign(r.to); return; }
      setBusy(false); setMsg(r.ok ? { ok: true, text: said ?? 'Done.' } : { ok: false, text: r.error });
    }}>{busy ? 'Working' : label}</button></div>
  </div>);
}
const ADDED = 'Passkey added. Use it the next time you sign in.';
export const PasskeySignIn = () => <Tap label="Sign in with a passkey" run={async () => answer(await passkeyAsk(), passkeySignIn)} />;
export const StaffPasskeyPass = ({ next }: { next: string }) => <Tap label="Use a passkey instead" run={async () => answer(await staffPasskeyAsk(), (a) => staffPasskeyPass(a, next))} />;
export const StaffPasskeyAdd = () => <Tap label="Add a passkey for this device" said={ADDED} run={async () => create(await staffPasskeyNew(), staffPasskeyAdd)} />;
/** The proof (PIN or password) comes in as a field of this form. */
export function PasskeyAdd({ children }: { children: ReactNode }) {
  const form = useRef<HTMLFormElement>(null);
  return (<form ref={form} className="stack" onSubmit={(e) => e.preventDefault()}>{children}
    <Tap label="Add a passkey" said={ADDED} run={async () => create(await passkeyNew(new FormData(form.current!)), passkeyAdd)} /></form>);
}
export function PasskeyRemove({ keys, children }: { keys: PasskeyRow[]; children: ReactNode }) {
  return (<ActionForm action={passkeyRemoveAction} submit="Remove this passkey" small>
    <div className="field"><label className="label" htmlFor="pkx">Passkey</label><select className="input" id="pkx" name="id" required>{keys.map((k) => <option key={k.id} value={k.id}>{k.name}, added {isoDay(k.created_at)}</option>)}</select></div>{children}</ActionForm>);
}
