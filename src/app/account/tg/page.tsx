import { redirect } from 'next/navigation';
import { LinkPage, linkMeta } from '@/features/account/LinkPage';
import { linkPeek } from '@/server/account';
import { botLinkAction } from '@/server/actions/sign-in-links';

// The one-time link from the bot to the website (10 minutes, once). The button uses it; opening the page does not.
export const metadata = linkMeta('Open your account');
export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string }> }) {
  const { t = '' } = await searchParams, who = await linkPeek('tg', t);
  if (!who) redirect('/account/sign-in?link=bad');
  return (<LinkPage title="Open your account" submit="Open my account" token={t} action={botLinkAction}>
    <p className="lead">This link opens the PiggyBank account of <strong className="mono">{who}</strong> in this browser.</p>
    <p className="muted">Continue only if you got this link from our bot yourself. Did somebody send it to you? Then close this page.</p>
  </LinkPage>);
}
