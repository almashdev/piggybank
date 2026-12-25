import { redirect } from 'next/navigation';
import { LinkPage, linkMeta } from '@/features/account/LinkPage';
import { accountPath } from '@/features/card/links';
import { call } from '@/lib/db/repo';
import { sha256hex } from '@/lib/crypto/enc';
import { getHolder, linkPeek } from '@/server/account';
import { botLinkAction } from '@/server/actions/sign-in-links';

// The one-time link from the bot to a page of the account (10 minutes, once). The button uses it; opening the page does
// not. to= names the page, from a fixed list. A browser that is already signed in as the same person goes straight there,
// so the second button of a message works too; a used or old link goes to the sign-in page, which then continues there.
export const metadata = linkMeta('Open your account');
export default async function Page({ searchParams }: { searchParams: Promise<{ t?: string; to?: string }> }) {
  const { t = '', to } = await searchParams, page = accountPath(to), h = await getHolder();
  if (h && !h.view_as && /^[0-9a-f]{48}$/.test(t) && await call<string | null>('ch_tg_web_peek', { p_token_hash: sha256hex(t) }).catch(() => null) === h.id) redirect(page);
  const who = await linkPeek('tg', t);
  if (!who) redirect(`/account/sign-in?link=bad${page === '/account' ? '' : `&next=${encodeURIComponent(page)}`}`);
  return (<LinkPage title="Open your account" submit="Open my account" token={t} to={page} action={botLinkAction}>
    <p className="lead">This link opens the PiggyBank account of <strong className="mono">{who}</strong> in this browser.</p>
    <p className="muted">Continue only if you got this link from our bot yourself. Did somebody send it to you? Then close this page.</p>
  </LinkPage>);
}
