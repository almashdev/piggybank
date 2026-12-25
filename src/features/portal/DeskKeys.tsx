'use client';
import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { SiteSearch } from '@almash/kit/src/search/SiteSearch.tsx';

const GO: Record<string, string> = { i: '/staff/inbox', t: '/staff', l: '/staff/leads', c: '/staff/cardholders', k: '/staff/cases', d: '/staff/todos' };
/** Search from anywhere (Ctrl K or /) and the keys of the desk: j and k move between rows, Enter opens, r goes to the reply,
 *  e presses the row's Done, g then i, t, l, c, k or d goes to a page. Never while the person is typing. */
export function DeskKeys() {
  const router = useRouter();
  useEffect(() => {
    let g = 0;
    const on = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null, k = (e.key ?? '').toLowerCase();
      if (e.metaKey || e.ctrlKey || e.altKey || document.querySelector('dialog[open]') || t?.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(t?.tagName ?? '')) return;
      if (Date.now() - g < 1200 && GO[k]) { g = 0; e.preventDefault(); router.push(GO[k]); return; }
      if (k === 'g') { g = Date.now(); return; }
      const rows = [...document.querySelectorAll<HTMLElement>('[data-row]')], at = rows.findIndex((r) => r.contains(document.activeElement));
      if ((k === 'j' || k === 'k') && rows.length) {
        e.preventDefault();
        const next = rows[Math.min(rows.length - 1, Math.max(0, at < 0 ? 0 : at + (k === 'j' ? 1 : -1)))]!;
        (next.querySelector<HTMLElement>('a, button') ?? next).focus(); next.scrollIntoView({ block: 'nearest' });
      } else if (k === 'r') { const box = document.querySelector<HTMLTextAreaElement>('[data-reply]'); if (box) { e.preventDefault(); box.focus(); } }
      else if (k === 'e' && at >= 0) { const b = rows[at]!.querySelector<HTMLButtonElement>('[data-done] button'); if (b) { e.preventDefault(); b.click(); } }
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, [router]);
  return <SiteSearch brand="the portal" groups={{}} mineUrl="/staff/search/find" navigate={(h) => router.push(h)} placeholder="A person, a case number, a transaction, a page"
    hint="Keys: j and k move, r replies, e is done, g then i opens the inbox." />;
}
