'use client';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { barOf, MORE_ICON, placeOf, PLACES } from './nav';

export const Icon = ({ d }: { d: string }) => <svg className="ico" viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" focusable="false"><path d={d} /></svg>;
const Dot = ({ n }: { n: number }) => (n > 0 ? <span className="dot">{n > 9 ? '9+' : n}<span className="sr"> new</span></span> : null);

/** On a wide screen: a side menu with every place. */
export function SideMenu({ unread }: { unread: number }) {
  const here = placeOf(usePathname() ?? '');
  return (<nav className="acct-side" aria-label="Your account">{PLACES.map((g) => <div key={g.group}><p>{g.group}</p>
    {g.items.map((p) => <Link key={p.href} href={p.href} aria-current={here === p.href ? 'page' : undefined}><Icon d={p.icon} />{p.name}{p.href === '/account/updates' && <Dot n={unread} />}</Link>)}</div>)}</nav>);
}
/** On a phone: the bar at the bottom, where the thumb is. */
export function BottomBar({ unread }: { unread: number }) {
  const here = barOf(usePathname() ?? '');
  const items = [...PLACES[0]!.items, { href: '/account/more', name: 'More', icon: MORE_ICON }];
  return (<nav className="acct-bar" aria-label="Main places">{items.map((p) => <Link key={p.href} href={p.href} aria-current={here === p.href ? 'page' : undefined} className={p.href === '/account/topup' ? 'is-main' : undefined}>
    <Icon d={p.icon} /><span>{p.name}</span>{p.name === 'More' && <Dot n={unread} />}</Link>)}</nav>);
}
