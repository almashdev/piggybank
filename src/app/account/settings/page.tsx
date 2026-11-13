import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { accountOptions, getHolder } from '@/server/account';
import { PushToggle } from '@/components/push';
import { vapidPublicKey } from '@/integrations/push';
import { publicSettings } from '@/server/public';
import { emailChangeAction, removePasswordAction, setPasswordAction, tgLinkAction, tgUnlinkAction } from '@/server/actions/account';

export default async function Page({ searchParams }: { searchParams: Promise<{ tg?: string }> }) {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  const [o, sp, pub] = await Promise.all([accountOptions(), searchParams, publicSettings()]);
  const pushKey = pub.push_on ? vapidPublicKey() : '';
  return (<>
    <p className="kicker">Your account</p><h1>Sign-in settings</h1>
    <p><Link href="/account">Back to your card</Link></p>
    <p className="muted">{h.email}</p>
    {h.view_as ? <p className="muted">Sign-in settings cannot be changed in a read-only view. Password set: {h.has_password ? 'yes' : 'no'}. Telegram connected: {h.telegram ? 'yes' : 'no'}.</p> : <>
      <h2>Email address</h2>
      <div className="card"><ActionForm action={emailChangeAction} submit="Send the confirmation link">
        <div className="field"><label className="label" htmlFor="new-email">New email address</label><input className="input" id="new-email" name="email" type="email" autoComplete="email" required maxLength={254} /></div>
        <p className="hint">We send a link to the new address. Nothing changes until you open it. Your card stays on this account.</p></ActionForm></div>
      {o.password && <><h2 style={{ marginTop: 32 }}>Password</h2>
        <div className="card"><p className="muted">{h.has_password ? 'A password is set. The email link keeps working too.' : 'Optional. The email link always signs you in, and it is how you get back in if you forget the password.'}</p>
          <ActionForm action={setPasswordAction} submit={h.has_password ? 'Change password' : 'Set password'}>
            <div className="field"><label className="label" htmlFor="pw-new">New password (12 characters or more)</label><input className="input" id="pw-new" name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={200} /></div>
            <div className="field"><label className="label" htmlFor="pw-again">The same password again</label><input className="input" id="pw-again" name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={200} /></div></ActionForm>
          {h.has_password && <ActionForm action={removePasswordAction} submit="Remove password" className="inline" small><input type="hidden" name="remove" value="1" /></ActionForm>}</div></>}
      {o.telegram && <><h2 style={{ marginTop: 32 }}>Telegram</h2>
        <div className="card">{sp.tg === 'wait' && <p className="alert" role="alert">Too many tries. Wait an hour.</p>}
          {h.telegram ? <><p className="ok-note">Telegram is connected. You can sign in through the bot.</p><ActionForm action={tgUnlinkAction} submit="Disconnect Telegram" className="inline" small><input type="hidden" name="unlink" value="1" /></ActionForm></>
            : <form action={tgLinkAction}><p className="muted">Connect your Telegram account to sign in through our bot. The bot opens: press Start there, then come back.</p><button className="btn btn--sm" type="submit" data-testid="tg-link">Connect Telegram</button></form>}</div></>}
      {pushKey && <><h2 style={{ marginTop: 32 }}>Push notices</h2>
        <div className="card"><p className="muted">Get a notice in this browser when support replies, when a price is ready and when a payment arrives.</p><PushToggle publicKey={pushKey} as="cardholder" /></div></>}
    </>}
  </>);
}
