'use client';
import { useId, useState } from 'react';

/** A box that narrows a list already on the page: it hides links that do not match and groups left empty. Without scripts the whole list shows. */
export function FilterBox({ list, label, placeholder }: { list: string; label: string; placeholder: string }) {
  const id = useId(), [left, setLeft] = useState<number | null>(null);
  const narrow = (q: string) => {
    const root = document.getElementById(list), want = q.trim().toLowerCase(); if (!root) return;
    let n = 0;
    for (const li of root.querySelectorAll<HTMLElement>('li')) { const on = (li.textContent ?? '').toLowerCase().includes(want); li.hidden = !on; if (on) n++; }
    for (const g of root.querySelectorAll<HTMLElement>('section')) g.hidden = !g.querySelector('li:not([hidden])');
    setLeft(want ? n : null);
  };
  return <div className="field fbox"><label className="label" htmlFor={id}>{label}</label><input className="input" id={id} type="search" autoComplete="off" placeholder={placeholder} onChange={(e) => narrow(e.target.value)} /><p className="hint" role="status">{left === null ? '' : left === 0 ? 'Nothing matches. Check the spelling, or ask in the bot.' : `${left} ${left === 1 ? 'match' : 'matches'}`}</p></div>;
}
