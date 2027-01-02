'use client';
import { useState } from 'react';
import { money } from '@/features/growth/fields';
import { leftToPlace, type Target } from './words';

interface Part { target: string; amount: string }
/** What one payment is for: one invoice or order, or several with an amount each. The parts travel in one hidden field. */
export function PayParts({ targets, amount = '', first }: { targets: Target[]; amount?: string; first?: string }) {
  const [total, setTotal] = useState(amount), [parts, setParts] = useState<Part[]>([{ target: first ?? '', amount: '' }]);
  const cur = targets.find((t) => t.target === parts[0]!.target)?.currency, many = parts.length > 1, left = leftToPlace(total, parts);
  const set = (n: number, p: Partial<Part>) => setParts((r) => r.map((x, i) => (i === n ? { ...x, ...p } : x)));
  const pick = (n: number, target: string) => { const t = targets.find((x) => x.target === target); set(n, { target }); if (t && !many && !total) setTotal((t.due_cents / 100).toFixed(2)); };
  return (<fieldset className="lines wide"><legend className="sr">The payment</legend>
    <input type="hidden" name="j:parts" value={JSON.stringify(many ? parts : [{ ...parts[0], amount: total }])} />
    <label className="fl"><span>{cur ? `Amount in ${cur}` : 'Amount'}</span><input className="input" name="amount" inputMode="decimal" value={total} onChange={(e) => setTotal(e.target.value)} required /></label>
    {parts.map((x, n) => { const t = targets.find((q) => q.target === x.target); return (<div className="lines__row" key={n}>
      <label className="fl lines__text"><span>{many ? `Part ${n + 1} is for` : 'It is for'}</span><select className="input" value={x.target} onChange={(e) => pick(n, e.target.value)} required><option value="">Choose</option>
        {targets.filter((q) => (!n || !cur || q.currency === cur) && !parts.some((o, i) => i !== n && o.target === q.target)).map((q) => <option key={q.target} value={q.target}>{q.name}{q.due_cents > 0 ? `: ${money(q.due_cents, q.currency)} due` : ''}</option>)}</select></label>
      {many && <><label className="fl"><span>Amount</span><input className="input" value={x.amount} onChange={(e) => set(n, { amount: e.target.value })} inputMode="decimal" placeholder={t && t.due_cents > 0 ? (t.due_cents / 100).toFixed(2) : '0.00'} required={n < parts.length - 1} /></label>
        <button className="btn btn--sm" type="button" aria-label={`Remove part ${n + 1}`} onClick={() => setParts((r) => r.filter((_, i) => i !== n))}>Remove</button></>}</div>); })}
    <div className="row"><button className="btn btn--sm" type="button" disabled={parts.length >= 20 || parts.length >= targets.length} title={parts.length >= targets.length ? 'Nothing else is waiting for a payment.' : undefined} onClick={() => setParts((r) => [...r, { target: '', amount: '' }])}>Split it over one more</button>
      {many && <span className="hint" aria-live="polite">{left === null ? 'Use numbers such as 100.00.' : left === 0 ? 'The parts add up.' : left > 0 ? `${money(left, cur ?? '')} is not placed yet. Leave the last amount empty and it takes the rest.` : `The parts are ${money(-left, cur ?? '')} more than the payment.`}</span>}</div></fieldset>);
}
