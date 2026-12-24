import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { getHolder } from '@/server/account';
import { pinResetFinishAction, pinResetStartAction } from '@/server/actions/account';

export const metadata = { title: 'Reset your PIN', referrer: 'no-referrer' as const };
const Pins = ({ id }: { id: string }) => <>
  <div className="field"><label className="label" htmlFor={`${id}-1`}>New 6-digit PIN</label><input className="input" id={`${id}-1`} name="new_pin" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="new-password" required /></div>
  <div className="field"><label className="label" htmlFor={`${id}-2`}>The same PIN again</label><input className="input" id={`${id}-2`} name="again" type="password" inputMode="numeric" pattern="[0-9]{6}" maxLength={6} autoComplete="new-password" required /></div>
</>;
// A forgotten PIN: a link to the account's email, or one recovery code. Both only while signed in, and money actions then wait.
export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const h = await getHolder(), { t = '' } = await searchParams;
  if (!h) return (<><p className="kicker">Your account</p><h1>Reset your PIN</h1><p className="lead">Sign in first, then open the link from the email again in the same browser.</p><p><Link className="btn btn--primary" href="/account/sign-in">Sign in</Link></p></>);
  if (!h.terms_ok || h.view_as) redirect('/account');
  return (<>
    <p className="kicker">Your account</p><h1>Reset your PIN</h1>
    <p><Link href="/account/security">Back to Security</Link></p>
    <p className="muted">After a reset, money actions wait 24 hours or more and your other browsers are signed out. That keeps your money safe if somebody else has your phone.</p>
    {t ? <div className="card"><h2>Choose a new PIN</h2><ActionForm action={pinResetFinishAction} submit="Set the new PIN"><input type="hidden" name="t" value={t} /><Pins id="l" /></ActionForm></div> : <>
      {h.email && <div className="card"><h2>By email</h2><p className="muted">We send a link to {h.email}.</p><ActionForm action={pinResetStartAction} submit="Email me a link">{null}</ActionForm></div>}
      <div className="card" style={{ marginTop: 16 }}><h2>With a recovery code</h2><ActionForm action={pinResetFinishAction} submit="Set the new PIN">
        <div className="field"><label className="label" htmlFor="rc">Recovery code</label><input className="input" id="rc" name="code" autoComplete="off" required maxLength={40} placeholder="ab12c-34de5-67f89-0ab12" /></div><Pins id="r" /></ActionForm></div></>}
  </>);
}
