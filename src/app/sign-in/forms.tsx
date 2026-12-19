'use client';
import { AppleRelayNote } from '@almash/kit/forms/relay-note';
import { useActionState } from 'react';
import Link from 'next/link';
import { confirmEnrolAction, signInAction, startEnrolAction, verifyCodeAction, type FormState } from './actions';

export function SignInForm({ next }: { next: string }) {
  const [st, run, pending] = useActionState<FormState, FormData>(signInAction, null);
  return (
    <form action={run} className="stack" noValidate>
      <input type="hidden" name="next" value={next} />
      <div className="field"><label className="label" htmlFor="email">Email</label><input className="input" id="email" name="email" type="email" autoComplete="username" required /><AppleRelayNote inputId="email" className="hint" /></div>
      <div className="field"><label className="label" htmlFor="password">Password</label><input className="input" id="password" name="password" type="password" autoComplete="current-password" required /></div>
      {st?.error && <p className="alert" role="alert">{st.error}</p>}
      <button className="btn btn--primary" type="submit" disabled={pending} title={pending ? 'One moment: this is still working.' : undefined}>{pending ? 'Checking' : 'Continue'}</button>
    </form>
  );
}

export function CodeForm({ next, stepUp }: { next: string; stepUp?: boolean }) {
  const [st, run, pending] = useActionState<FormState, FormData>(verifyCodeAction, null);
  return (
    <form action={run} className="stack" noValidate>
      <input type="hidden" name="next" value={next} />
      <div className="field">
        <label className="label" htmlFor="code">{stepUp ? 'Code from your authenticator app, to confirm it is you' : 'Code from your authenticator app'}</label>
        <input className="input" id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={11} required autoFocus />
        <p className="hint">Lost your phone? Enter one of your recovery codes instead. The super admin can reset your authenticator.</p>
      </div>
      {st?.error && <p className="alert" role="alert">{st.error}</p>}
      <button className="btn btn--primary" type="submit" disabled={pending} title={pending ? 'One moment: this is still working.' : undefined}>{pending ? 'Checking' : 'Confirm'}</button>
    </form>
  );
}

/** First sign-in: there is no skip. Set up, confirm with a code, save the ten recovery codes. */
export function EnrolForm({ next }: { next: string }) {
  const [st, start, starting] = useActionState<FormState, FormData>(startEnrolAction, null);
  const [done, confirm, confirming] = useActionState<FormState, FormData>(confirmEnrolAction, null);
  if (done?.codes) return (
    <div className="stack">
      <p className="ok-note">Your authenticator is set up.</p>
      <p>Save these recovery codes somewhere safe. Each works once if you lose your phone. They are not shown again.</p>
      <ul className="mono" data-testid="recovery-codes">{done.codes.map((c) => <li key={c}>{c}</li>)}</ul>
      <Link className="btn btn--primary" href={done.next ?? next}>I saved them, continue</Link>
    </div>
  );
  if (!st?.setup) return (
    <form action={start} className="stack">
      <input type="hidden" name="next" value={next} />
      <p>Team sign-in always needs a second step. Install an authenticator app (Google Authenticator, 1Password, Authy, Microsoft Authenticator) on your phone, then continue.</p>
      {st?.error && <p className="alert" role="alert">{st.error}</p>}
      <button className="btn btn--primary" type="submit" disabled={starting} title={starting ? 'One moment: this is still working.' : undefined}>Set up my authenticator</button>
    </form>
  );
  return (
    <form action={confirm} className="stack" noValidate>
      <input type="hidden" name="next" value={next} />
      <p>Scan this code with the app, or type the key.</p>
      <div style={{ maxWidth: 220 }} role="img" aria-label="QR code for the authenticator app" dangerouslySetInnerHTML={{ __html: st.setup.qr }} />
      <p className="mono">{st.setup.secret.replace(/(.{4})/g, '$1 ').trim()}</p>
      <div className="field"><label className="label" htmlFor="code">The 6-digit code the app shows</label>
        <input className="input" id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={6} required /></div>
      {done?.error && <p className="alert" role="alert">{done.error}</p>}
      <button className="btn btn--primary" type="submit" disabled={confirming} title={confirming ? 'One moment: this is still working.' : undefined}>Confirm</button>
    </form>
  );
}
