'use client';
import { useEffect } from 'react';
import { pointed } from '../../apps/piggybank-native/src/shared/sums.ts';

/** A phone set to a region that writes 12,50 has a comma key and no point, and our forms ask for a point. When a person leaves an amount field or
 *  sends the form, 12,50 becomes 12.50 and $1,250 becomes 1250, before the browser checks it. One listener for every form.
 *  A field that can go below zero has data-amount and no inputMode: an iPhone's decimal keys have no minus. */
export function Amounts() {
  useEffect(() => {
    const on = (e: Event) => {
      const f = e.target;
      if (!(f instanceof HTMLInputElement) || (f.inputMode !== 'decimal' && !('amount' in f.dataset)) || f.type !== 'text' || !f.value.includes(',')) return;
      const v = pointed(f.value);
      if (!/^-?\d*\.?\d*$/.test(v)) return;
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(f, v);   // React hears this one too
      f.dispatchEvent(new Event('input', { bubbles: true }));
    };
    document.addEventListener('change', on, true);
    return () => document.removeEventListener('change', on, true);
  }, []);
  return null;
}
