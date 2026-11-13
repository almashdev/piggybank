import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { TelegramButton } from '@/components/site';
import { getHolder, issuerState } from '@/server/account';
import { requestLinkAction } from '@/server/actions/account';

export default async function Page({ searchParams }: { searchParams: Promise<{ link?: string }> }) {
  if (await getHolder()) redirect('/account');
  const [st, sp] = await Promise.all([issuerState(), searchParams]);
  if (st.mode === 'off') return (<><p className="kicker">Your account</p><h1>The cardholder portal opens soon</h1><p className="lead">Until then, everything about your card is in the Telegram bot.</p><TelegramButton from="/account/sign-in" /></>);
  return (<>
    <p className="kicker">Your account</p><h1>Sign in with a link</h1>
    <p className="lead">Enter your email and we send a sign-in link. There is no password to remember.</p>
    {sp.link === 'bad' && <p className="alert" role="alert">That link was already used or has expired. Ask for a new one.</p>}
    <div className="card"><ActionForm action={requestLinkAction} submit="Email me a link">
      <div className="sr" aria-hidden="true"><label>Leave this empty<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
      <div className="field"><label className="label" htmlFor="acct-email">Email</label><input className="input" id="acct-email" name="email" type="email" autoComplete="email" required maxLength={254} /></div>
    </ActionForm></div>
  </>);
}
