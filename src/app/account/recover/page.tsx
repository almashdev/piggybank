import Link from 'next/link';
import { ActionForm } from '@/components/client';
import { Guard } from '@/features/site/forms';
import { recoverAction } from '@/server/actions/card';

export const metadata = { title: 'Sign in with a recovery code', robots: { index: false, follow: false } };
export default function Page() {
  return (<>
    <p className="kicker">Lost your Telegram account?</p><h1>Sign in with a recovery code</h1>
    <p className="lead">Use one of the 10 codes you saved. Money actions then wait 48 hours while you connect your new Telegram account.</p>
    <div className="card"><ActionForm action={recoverAction} submit="Sign in">
      <div className="field"><label className="label" htmlFor="who">Your account</label><input className="input" id="who" name="who" required autoComplete="username" maxLength={254} aria-describedby="who-hint" /><p className="hint" id="who-hint">Your email, your Telegram name, or the account name saved with your codes.</p></div>
      <div className="field"><label className="label" htmlFor="code">Recovery code</label><input className="input" id="code" name="code" required autoComplete="one-time-code" placeholder="ab12c-34de5-67f89-0ab12" maxLength={40} /></div>
      <Guard /></ActionForm></div>
    <p><Link href="/account/sign-in">Other ways to sign in</Link></p>
  </>);
}
