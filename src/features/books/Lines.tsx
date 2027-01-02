'use client';
import { useState } from 'react';

export interface Line { text: string; qty: string; price: string }
const EMPTY: Line = { text: '', qty: '1', price: '' };
/** The lines of an invoice: what it is for, how many and the price of one. They travel in one hidden field. */
export function Lines({ first }: { first?: Line[] }) {
  const [rows, setRows] = useState<Line[]>(first?.length ? first : [EMPTY]);
  const set = (n: number, k: keyof Line, v: string) => setRows((r) => r.map((x, i) => (i === n ? { ...x, [k]: v } : x)));
  const cents = rows.reduce((s, x) => s + Math.round(Number(x.qty) * Number(x.price) * 100), 0);
  return (<fieldset className="lines wide"><legend className="label">What the invoice is for</legend>
    <input type="hidden" name="j:lines" value={JSON.stringify(rows)} />
    {rows.map((x, n) => <div className="lines__row" key={n}>
      <label className="fl lines__text"><span>For</span><input className="input" value={x.text} onChange={(e) => set(n, 'text', e.target.value)} required maxLength={200} /></label>
      <label className="fl"><span>How many</span><input className="input" value={x.qty} onChange={(e) => set(n, 'qty', e.target.value)} inputMode="decimal" required /></label>
      <label className="fl"><span>Price of one</span><input className="input" value={x.price} onChange={(e) => set(n, 'price', e.target.value)} inputMode="decimal" placeholder="100.00" required /></label>
      <button className="btn btn--sm" type="button" aria-label={`Remove line ${n + 1}`} disabled={rows.length === 1} title={rows.length === 1 ? 'An invoice has at least one line.' : undefined} onClick={() => setRows((r) => r.filter((_, i) => i !== n))}>Remove</button></div>)}
    <div className="row"><button className="btn btn--sm" type="button" disabled={rows.length >= 20} title={rows.length >= 20 ? 'An invoice has up to 20 lines.' : undefined} onClick={() => setRows((r) => [...r, EMPTY])}>Add a line</button>
      <span className="hint" aria-live="polite">{Number.isFinite(cents) && cents > 0 ? `Lines together: ${(cents / 100).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : 'Use numbers such as 2 and 100.00.'}</span></div></fieldset>);
}
