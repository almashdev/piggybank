import { redirect } from 'next/navigation';
import { LinkPage, linkMeta } from '@/features/account/LinkPage';
import { linkPeek } from '@/server/account';
import { emailConfirmAction, emailStopAction } from '@/server/actions/sign-in-links';

// Two links of one change of email: ?t= went to the new address and confirms it, ?stop= went to the old one and stops it.
export const metadata = linkMeta('Your email address');
export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string; stop?: string }> }) {
  const { t = '', stop = '' } = await searchParams;
  const who = await linkPeek(stop ? 'email_stop' : 'email', stop || t);
  if (!who) redirect('/account/sign-in?email=bad');
  if (stop) return (<LinkPage title="Keep your old email address" submit="Stop the change" token={stop} action={emailStopAction}>
    <p className="lead">Your account is about to move to <strong className="mono">{who}</strong>. Stop it if that was not you.</p>
    <p className="muted">Every browser is signed out too. You then sign in with your old address as before.</p>
  </LinkPage>);
  return (<LinkPage title="Confirm your new email address" submit="Use this address" token={t} action={emailConfirmAction}>
    <p className="lead">Use <strong className="mono">{who}</strong> for your PiggyBank account.</p>
    <p className="muted">If the account already has an address, the change waits a day for your safety. The old address can stop it.</p>
  </LinkPage>);
}
