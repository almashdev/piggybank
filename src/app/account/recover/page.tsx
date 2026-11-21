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
      <div className="field"><label className="label" htmlFor="code">Recovery code</label><input className="input" id="code" name="code" required autoComplete="one-time-code" placeholder="ab12c-34de5" maxLength={20} /></div>
      <Guard /></ActionForm></div>
    <p><Link href="/account/sign-in">Other ways to sign in</Link></p>
  </>);
}
