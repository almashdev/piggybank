import '@/styles/access.css';
import Link from 'next/link';
import { getHolder } from '@/server/account';
import { viewAsExitAction } from '@/server/actions/view-as';

export const metadata = { title: 'Your PiggyBank account', robots: { index: false, follow: false } };
export const dynamic = 'force-dynamic';
export default async function Layout({ children }: { children: React.ReactNode }) {
  const h = await getHolder().catch(() => null);
  return (<>
    <header className="site-head"><div className="wrap"><Link className="logo" href="/" aria-label="PiggyBank home"><b>Piggy</b>Bank<i /></Link><Link className="btn btn--sm" href="/contact">Help</Link></div></header>
    {h?.view_as && <div className="wrap narrow" data-testid="view-as"><form action={viewAsExitAction} className="alert" role="status" style={{ marginTop: 16 }}>
      <strong>Read-only view.</strong> You are looking at the account of {h.email} as a team member. Nothing can be changed here and card data is hidden. <button className="btn btn--sm" type="submit">Leave this view</button></form></div>}
    <main id="main" className="wrap narrow page">{children}</main>
  </>);
}
