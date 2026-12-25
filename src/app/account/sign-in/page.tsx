import Link from 'next/link';
import { redirect } from 'next/navigation';
import { AppleRelayNote } from '@almash/kit/forms/relay-note';
import { ActionForm } from '@/components/client';
import { PasskeySignIn } from '@/features/account/Passkey';
import { Guard } from '@/features/site/forms';
import { TelegramButton } from '@/components/site';
import { accountOptions, getHolder, issuerState } from '@/server/account';
import { passwordSignInAction, requestLinkAction, tgLoginStartAction } from '@/server/actions/account';

export default async function Page({ searchParams }: { searchParams: Promise<{ link?: string; email?: string; tg?: string }> }) {
  if (await getHolder()) redirect('/account');
  const [st, sp, o] = await Promise.all([issuerState(), searchParams, accountOptions()]);
  if (st.mode === 'off') return (<><p className="kicker">Your account</p><h1>The cardholder portal opens soon</h1><p className="lead">Until then, everything about your card is in the Telegram bot.</p><TelegramButton from="/account/sign-in" /></>);
  return (<>
    <p className="kicker">Your account</p><h1>Sign in with a link</h1>
    <p className="lead">Enter your email and we send a sign-in link. There is no password to remember.</p>
    {sp.link === 'bad' && <p className="alert" role="alert">That link was already used or has expired. Ask for a new one.</p>}
    {sp.email === 'waiting' && <p className="ok-note" role="status">Your new address is confirmed. The change waits for your safety. Until then, sign in with your old address.</p>}
    {sp.email === 'stopped' && <p className="ok-note" role="status">The change was stopped and every browser was signed out. Sign in with your address as before, then change your PIN if somebody may know it.</p>}
    {sp.email === 'changed' && <p className="ok-note" role="status">Your email address was changed. Sign in with the new address.</p>}
    {sp.email === 'bad' && <p className="alert" role="alert">That link was already used, has expired, or the address belongs to another account. Nothing changed.</p>}
    {sp.tg === 'wait' && <p className="alert" role="alert">Telegram sign-in is not available right now. Use the email link.</p>}
    <div className="card"><ActionForm action={requestLinkAction} submit="Email me a link">
      <div className="field"><label className="label" htmlFor="acct-email">Email</label><input className="input" id="acct-email" name="email" type="email" autoComplete="email" required maxLength={254} /><AppleRelayNote inputId="acct-email" className="hint" /></div>
      <Guard />
    </ActionForm></div>
    {o.password && <details className="card" style={{ marginTop: 16 }}><summary>Sign in with a password instead</summary>
      <p className="hint">Only if you set one on your account page. The email link always works.</p>
      <ActionForm action={passwordSignInAction} submit="Sign in">
        <div className="field"><label className="label" htmlFor="pw-email">Email</label><input className="input" id="pw-email" name="email" type="email" autoComplete="email" required maxLength={254} /></div>
        <div className="field"><label className="label" htmlFor="pw-pass">Password</label><input className="input" id="pw-pass" name="password" type="password" autoComplete="current-password" required maxLength={200} /></div>
        <Guard />
      </ActionForm></details>}
    <div className="card" style={{ marginTop: 16 }}><p>Saved a passkey on this device? Sign in with your finger, face or device PIN.</p><PasskeySignIn /></div>
    {o.telegram && <form action={tgLoginStartAction} className="card" style={{ marginTop: 16 }}><p>Connected Telegram on your account page? Sign in through our bot.</p>
      <button className="btn btn--sm" type="submit" data-testid="tg-login">Sign in with Telegram</button></form>}
    <p style={{ marginTop: 20 }}>Lost your Telegram account or your email? <Link href="/account/recover">Use a recovery code</Link></p>
  </>);
}
