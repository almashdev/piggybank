import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Icon } from '@/features/account/AccountMenu';
import { PLACES } from '@/features/account/nav';
import { Footer } from '@/features/card/ui';
import { call } from '@/lib/db/repo';
import { getHolder } from '@/server/account';
import { accountSignOutAction } from '@/server/actions/account';
import { SignOutForm } from '@/features/uploads/SignOutForm';

export const metadata = { title: 'More' };
// Everything that is not in the phone's bottom bar, with a line on what it is for.
export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  const biz = await call<{ businesses: Array<{ name: string }> }>('biz_home', { p_sid: h.sid }).then((b) => b.businesses).catch(() => []);
  return (<>
    <h1>More</h1>
    {PLACES.slice(1).map((g) => <section key={g.group} className="menu-list"><h2>{g.group}</h2>
      {g.items.map((p) => <Link key={p.href} href={p.href}><Icon d={p.icon} /><span><strong>{p.name}</strong><small>{p.hint}</small></span></Link>)}</section>)}
    {biz.length > 0 && <section className="menu-list"><h2>Your business</h2><Link href="/account/business"><Icon d="M4 20V9l8-5 8 5v11zM9 20v-6h6v6" /><span><strong>{biz.map((b) => b.name).join(', ')}</strong><small>Requests, quotes, offers and invoices</small></span></Link></section>}
    {!h.view_as && <SignOutForm as="account" action={accountSignOutAction} style={{ marginTop: 24 }} />}
    <Footer />
  </>);
}
