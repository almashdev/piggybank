'use client';
import { useActionState, useEffect, useState } from 'react';
import { Said } from '@almash/kit/ui/said';
import { bulkAct } from '@/server/actions/desk';

export interface BulkChoice { act: string; label: string; with?: Record<string, string>; ask?: string }
/** The bar for the rows ticked in a list. The ticks are inputs of this form (form="<id>"), because the rows hold forms of their own. */
export function BulkBar({ id, path, choices, noun = 'selected' }: { id: string; path: string; choices: BulkChoice[]; noun?: string }) {
  const [st, run, pending] = useActionState(bulkAct, null);
  const [n, setN] = useState(0), [all, setAll] = useState(false);
  const ticks = () => [...document.querySelectorAll<HTMLInputElement>(`input[type="checkbox"][form="${id}"]`)];
  useEffect(() => {
    const on = (e: Event) => { if ((e.target as HTMLInputElement).getAttribute?.('form') === id) { const t = ticks(); setN(t.filter((x) => x.checked).length); setAll(t.length > 0 && t.every((x) => x.checked)); } };
    document.addEventListener('change', on);
    return () => document.removeEventListener('change', on);
  });
  useEffect(() => { if (st?.ok) { for (const t of ticks()) t.checked = false; } // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [st]);
  const count = st?.ok && pending ? 0 : n;
  return (
    <form id={id} action={(fd) => { run(fd); setN(0); setAll(false); }} className={`bulk${count ? ' is-on' : ''}`}>
      <input type="hidden" name="_path" value={path} />
      <label className="bulk__all"><input type="checkbox" checked={all} onChange={(e) => { const v = e.target.checked; for (const t of ticks()) t.checked = v; setAll(v); setN(v ? ticks().length : 0); }} /> Select all on this page</label>
      {choices.map((c) => <button key={c.label} className="btn btn--sm" type="submit" name="_do" value={JSON.stringify({ act: c.act, with: c.with ?? {} })} disabled={!count || pending}
        title={count ? undefined : 'Tick at least one row first.'} onClick={(e) => { if (c.ask && !window.confirm(c.ask.replace('{n}', String(count)))) e.preventDefault(); }}>{pending ? 'Working' : c.label.replace('{n}', String(count))}</button>)}
      <span className="hint" aria-live="polite">{count} {noun}</span>
      {st?.error && <p className="alert" role="alert">{st.error}</p>}
      <Said text={st?.ok} at={st} className="ok-note" />
    </form>
  );
}
