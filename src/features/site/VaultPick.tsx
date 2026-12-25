'use client';
import { useState } from 'react';
import { CardArt } from './hero/CardArt';
import { pad3 } from './figures.ts';

/** The metal card with the number you pick on it. Only numbers that are open today can be picked. */
export function VaultPick({ free, total }: { free: number[]; total: number }) {
  const open = new Set(free), [n, setN] = useState(free[Math.floor(free.length / 2)] ?? null);
  return (
    <div className="vp">
      <div className="vp-card"><span className="pc pc--still" aria-hidden="true"><span className="pc-body"><CardArt tier="vault" name="Vault" serial={n ? pad3(n) : null} /></span></span></div>
      <fieldset className="vp-grid"><legend>{free.length === 0 ? 'Every number has an owner' : <><b>{free.length}</b> of {total} numbers are open. Pick one to see it on the card.</>}</legend>
        {Array.from({ length: total }, (_, i) => i + 1).map((x) => <label key={x} className={open.has(x) ? undefined : 'is-taken'}><input type="radio" name="vault-number" value={x} checked={x === n} disabled={!open.has(x)} onChange={() => setN(x)} /><span>{pad3(x)}{open.has(x) ? '' : <span className="sr"> taken</span>}</span></label>)}
      </fieldset>
    </div>
  );
}
