import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { LinkPage, linkMeta } from '@/features/account/LinkPage';
import { sha256hex } from '@/lib/crypto/enc';
import { LINK_COOKIE, linkPeek } from '@/server/account';
import { signInLinkAction } from '@/server/actions/sign-in-links';

// The link from the sign-in email. Opening it changes nothing (mail scanners open links); the button signs in. A browser
// that did not ask for the link says so first, so nobody is signed in to somebody else's account by a link they were sent.
export const metadata = linkMeta('Sign in');
export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t = '' } = await searchParams, who = await linkPeek('login', t);
  if (!who) redirect('/account/sign-in?link=bad');
  const mine = (await cookies()).get(LINK_COOKIE)?.value === sha256hex(t);
  return (<LinkPage title="Sign in" submit="Sign in" token={t} action={signInLinkAction} ask={mine ? undefined : 'I asked for this link myself.'}>
    <p className="lead">This link signs you in to the account of <strong className="mono">{who}</strong>.</p>
    {!mine && <p className="alert" role="note">This link was asked for in another browser or app. Did somebody send it to you? Then close this page.</p>}
  </LinkPage>);
}
