'use client';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';

// The portal menu on a phone (ported from the reference platform's release 44): a Menu button; open, the menu covers the
// page with its button kept at the top, so a long menu scrolls and still closes. Esc and a new page close it. On a wide
// screen it is the menu as before.
export function PortalMenu({ className, label = 'Portal', children }: { className: string; label?: string; children: React.ReactNode }) {
  const path = usePathname();
  // open on the page it was opened on: a new page closes it without an effect
  const [openOn, setOpenOn] = useState<string | null>(null);
  const open = openOn === path;
  useEffect(() => {
    if (!open) return;
    const on = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpenOn(null); };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, [open]);
  return (
    <nav className={`${className} pmenu${open ? ' is-open' : ''}`} aria-label={label}>
      <button type="button" className="pmenu__toggle" aria-expanded={open} onClick={() => setOpenOn(open ? null : path)} data-testid="portal-menu">{open ? 'Close menu' : 'Menu'}</button>
      {children}
    </nav>
  );
}
