import '@/styles/access.css';
import '@/styles/account.css';
import Link from 'next/link';
import { RowAsked } from '@almash/kit/list/tools';
import '@almash/kit/list/list.css';
import { KeepPlace } from '@almash/kit/src/ui/keep-place.ts';
import { ToastHost } from '@/components/toast';
import { BottomBar, SideMenu } from '@/features/account/AccountMenu';
import { MotionChoice } from '@/components/motion';
import { call } from '@/lib/db/repo';
import { getHolder } from '@/server/account';
import { viewAsExitAction } from '@/server/actions/view-as';
import { FileTray } from '@/features/uploads/Trays';
import { PushKeep } from '@/components/push';
import { vapidPublicKey } from '@/integrations/push';
import { publicSettings } from '@/server/public';
import { Speak } from '@/components/speak';
import { voiceOn } from '@/server/mobile-voice';

export const metadata = { title: 'Your PiggyBank account', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
export default async function Layout({ children }: { children: React.ReactNode }) {
  const h = await getHolder().catch(() => null), open = !!h?.terms_ok;
  const unread = open && !h.view_as ? await call<{ unread: number }>('ch_notices', { p_sid: h.sid, p_limit: 1 }).then((n) => n.unread).catch(() => 0) : 0;
  const pushKey = h && !h.view_as && (await publicSettings()).push_on ? vapidPublicKey() : '';
  return (<div className={`acct${open ? ' acct--in' : ''}`}>
    <ToastHost /><RowAsked /><MotionChoice /><FileTray as="account" user={h && !h.view_as ? h.id : null} />{h && pushKey && <PushKeep publicKey={pushKey} as="cardholder" who={h.id} />}{open && !h.view_as && voiceOn() && <Speak who={h.id} />}
    <header className="site-head"><div className="wrap acct-wrap"><Link className="logo" href={open ? '/account' : '/'} aria-label={open ? 'Your account' : 'PiggyBank home'}><b>Piggy</b>Bank<i /></Link>
      <Link className="btn btn--sm" href={open ? '/account/cases' : '/contact'}>Help</Link></div></header>
    <div className="wrap acct-wrap acct-grid">
      {open && <SideMenu unread={unread} />}
      <main id="main" className="page acct-main">
        {h?.view_as && <form action={viewAsExitAction} className="alert" role="status" data-testid="view-as"><p><strong>Read-only view.</strong> You are looking at the account of {h.email} as a team member. Nothing can be changed here and card data is hidden.</p>
          <button className="btn btn--sm" type="submit">Leave this view</button></form>}
        {children}
      </main><KeepPlace />
    </div>
    {open && <BottomBar unread={unread} />}
  </div>);
}
