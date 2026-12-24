'use client';
import Link from 'next/link';
import { usePathname, useSearchParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { currentItem, type MenuGroup } from './menu';

// The portal menu. On a wide screen: the groups, the one with the current page open. On a phone: one bar with a Menu button;
// open, the menu covers the page under that bar. Esc, a link and a new page close it. The tools (guide, news, bug report,
// sound, sign out) stay in the page while the menu is closed, so a dialog of theirs can still open.
export function PortalMenu({ groups, counts, who, children }: { groups: MenuGroup[]; counts: Record<string, number>; who: string; children: React.ReactNode }) {
  const path = usePathname(), query = useSearchParams().toString(), here = `${path}?${query}`;
  const [openOn, setOpenOn] = useState<string | null>(null);   // open on the page it was opened on: a new page closes it without an effect
  const open = openOn === here, now = currentItem(groups, path, query);
  const waiting = (counts.inbox ?? 0) + (counts.cases ?? 0);
  useEffect(() => {
    if (!open) return;
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape' && !document.querySelector('dialog[open]')) setOpenOn(null); };
    addEventListener('keydown', on);
    document.documentElement.classList.add('menu-open');
    return () => { removeEventListener('keydown', on); document.documentElement.classList.remove('menu-open'); };
  }, [open]);
  return (<>
    <button type="button" className="menu-btn" aria-expanded={open} aria-controls="portal-menu" onClick={() => setOpenOn(open ? null : here)} data-testid="portal-menu">
      {open ? 'Close menu' : 'Menu'}{!open && waiting > 0 && <span className="count" aria-label={`${waiting} waiting`}>{waiting > 99 ? '99+' : waiting}</span>}
    </button>
    <div className={`menu${open ? ' is-open' : ''}`} id="portal-menu">
      <nav className="menu__nav" aria-label="Portal" onClick={(e) => { if ((e.target as HTMLElement).closest('a')) setOpenOn(null); }}>
        {groups.map((g) => { const sum = g.items.reduce((n, i) => n + (i.count ? counts[i.count] ?? 0 : 0), 0); return (
          <details key={`${g.key}${g.items.some((i) => i.h === now)}`} className="menu__group" open={['today', 'inbox', 'people'].includes(g.key) || g.items.some((i) => i.h === now)}>
            <summary>{g.n}{sum > 0 && <span className="count count--shut" aria-label={`${sum} waiting`}>{sum > 99 ? '99+' : sum}</span>}</summary>
            {g.items.map((i) => { const c = i.count ? counts[i.count] ?? 0 : 0; return <Link key={i.h} href={i.h} aria-current={i.h === now ? 'page' : undefined}>{i.n}{c > 0 && <span className="count">{c > 99 ? '99+' : c}</span>}</Link>; })}
          </details>); })}
      </nav>
      <div className="menu__tools"><p className="hint">{who}</p>{children}</div>
    </div>
  </>);
}
