'use client';
import { useActionState, useEffect, useState } from 'react';
import { Said } from '@almash/kit/ui/said';
import { saveSettings } from '@/server/actions/desk';
import { choicesOf, limitText, shown, type Setting } from './setting-field';

/** One Save for every field on the page. What changed is counted in the bar, and leaving with unsaved changes asks first. */
export function SettingsForm({ rows }: { rows: Setting[] }) {
  const [st, run, pending] = useActionState(saveSettings, null);
  const [v, setV] = useState<Record<string, string>>({});
  const changed = rows.filter((r) => r.key in v && v[r.key] !== shown(r));
  useEffect(() => { if (!changed.length) return; const on = (e: BeforeUnloadEvent) => e.preventDefault(); addEventListener('beforeunload', on); return () => removeEventListener('beforeunload', on); }, [changed.length]);
  const val = (r: Setting) => v[r.key] ?? shown(r), set = (k: string) => (e: { target: { value: string } }) => setV((o) => ({ ...o, [k]: e.target.value }));
  return (
    <form action={run} className="sets">
      {rows.map((r) => { const lim = limitText(r), opts = choicesOf(r), p = { id: `s-${r.key}`, name: `s:${r.kind}:${r.key}`, className: 'input', value: val(r), onChange: set(r.key), 'aria-describedby': lim ? `l-${r.key}` : undefined }, dirty = changed.includes(r);
        return (<div key={r.key} className={`set${dirty ? ' is-dirty' : ''}`}>
          <label className="label" htmlFor={p.id}>{r.label}{r.money && <span className="badge">needs a second Admin</span>}{dirty && <span className="badge badge--new">Changed</span>}</label>
          <input type="hidden" name={`was:${r.key}`} value={shown(r)} />
          {r.kind === 'switch' ? <select {...p}><option value="true">On</option><option value="false">Off</option></select>
            : opts.length ? <select {...p}>{!opts.some(([x]) => x === val(r)) && <option value={val(r)}>{val(r) || 'Choose'}</option>}{opts.map(([x, l]) => <option key={x} value={x}>{l}</option>)}</select>
            : r.kind === 'number' ? <input {...p} type="number" step={r.whole ? 1 : 'any'} inputMode="decimal" min={r.min ?? undefined} max={r.max ?? undefined} required />
            : r.kind === 'longtext' || r.kind === 'list' ? <textarea {...p} maxLength={4000} rows={3} data-voice="off" />
            : <input {...p} maxLength={4000} type={r.kind === 'url' ? 'url' : 'text'} />}
          {lim && <p className="hint" id={`l-${r.key}`}>{lim}</p>}
          {typeof r.waiting === 'string' && <p><span className="badge badge--hot">Waiting for a second Admin: {r.waiting}</span></p>}
        </div>); })}
      <div className={`savebar${changed.length ? ' is-on' : ''}`} role="region" aria-label="Save">
        <span>{changed.length ? `${changed.length} ${changed.length === 1 ? 'change' : 'changes'} not saved yet` : 'No changes yet'}</span>
        {st?.error && <span className="alert" role="alert">{st.error}</span>}<Said text={st?.ok} at={st} className="ok-note" />
        {changed.length > 0 && <button type="button" className="btn btn--sm" onClick={() => setV({})}>Undo</button>}
        <button className="btn btn--primary btn--sm" type="submit" disabled={pending || !changed.length} title={changed.length ? undefined : 'Change a setting first.'} data-guide="settings-save">{pending ? 'Working' : 'Save all'}</button>
      </div>
    </form>
  );
}
