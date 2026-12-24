import '@almash/kit/src/learn/learn.css';
import { AdminEmailRules, type EmailRuleRow } from '@almash/kit/src/ui/AdminEmailRules.tsx';
import { Do, Head, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';
import { emailRuleSet } from '@/server/actions/heal';

interface Row { key: string; value: unknown; label: string; grp: string; kind: string; updated_at: string; min: number | null; max: number | null; whole: boolean; choices: string[] | null; hint: string | null; money: boolean; waiting: string | null }
const range = (r: Row) => (r.min !== null && r.max !== null ? `${r.min} to ${r.max}` : r.min !== null ? `${r.min} or more` : r.max !== null ? `up to ${r.max}` : '');
interface W { kind: string; points: number; label: string }
export default async function Page() {
  const [rows, weights, emailRules] = await Promise.all([read<Row[]>('admin', 'settings'), read<W[]>('admin', 'signal_weights'), read<EmailRuleRow[]>('admin', 'email_rules')]);
  const groups = [...new Set(rows.map((r) => r.grp))];
  return (<>
    <Head title="Settings" purpose="Wording, switches and limits. A change is saved at once and written to the audit log. A setting that moves money or guards it waits for a second Admin first (Cards, Second Admin)." topics={['settings']} />
    <AdminEmailRules rows={emailRules} set={emailRuleSet} />
    {groups.map((g) => <section className="panel" key={g}><h2>{g.charAt(0).toUpperCase() + g.slice(1)}</h2><div className="stack">
      {rows.filter((r) => r.grp === g).map((r) => (
        <div key={r.key}><Do tier="admin" name="setting_set" path="/admin/settings" set={{ key: r.key }} submit={r.money ? 'Ask a second Admin' : 'Save'} inline={r.kind !== 'longtext'}>
          <label className="label" htmlFor={`s-${r.key}`}>{r.label}{r.money && <> <span className="badge">needs a second Admin</span></>}</label>
          {r.choices ? <select className="input" id={`s-${r.key}`} name={r.kind === 'number' ? 'n:value' : 'value'} defaultValue={String(r.value ?? '')}>{r.choices.map((c) => <option key={c} value={c}>{c.replace(/_/g, ' ') || 'not set'}</option>)}</select>
            : r.kind === 'switch' ? <select className="input" id={`s-${r.key}`} name="j:value" defaultValue={String(r.value === true)}><option value="true">On</option><option value="false">Off</option></select>
            : r.kind === 'number' ? <input className="input" id={`s-${r.key}`} name="n:value" type="number" min={r.min ?? undefined} max={r.max ?? undefined} step={r.whole ? 1 : 'any'} defaultValue={Number(r.value)} required />
            : r.kind === 'longtext' ? <><textarea className="input" id={`s-${r.key}`} name="value" defaultValue={String(r.value ?? '')} maxLength={4000} /><span className="hint">Saved {when(r.updated_at)}</span></>
            : <input className="input" id={`s-${r.key}`} name="value" defaultValue={String(r.value ?? '')} maxLength={4000} type={r.kind === 'url' ? 'url' : 'text'} />}
          {(range(r) || r.hint) && <span className="hint">{[r.kind === 'number' ? range(r) : '', r.hint].filter(Boolean).join('. ')}</span>}
          {r.waiting !== null && <span className="badge badge--hot">Waiting for a second Admin: {r.waiting}</span>}
        </Do></div>))}
    </div></section>)}
    <section className="panel"><h2>Lead intent points</h2><p className="hint">Points per action. Each action counts at most 3 times in 7 days. Hot at 60, warm at 30.</p><div className="stack">
      {weights.map((w) => <Do key={w.kind} tier="admin" name="signal_weight_set" path="/admin/settings" set={{ kind: w.kind }} submit="Save"><label className="label" htmlFor={`w-${w.kind}`}>{w.label}</label><input className="input" id={`w-${w.kind}`} name="n:points" type="number" min={0} max={100} defaultValue={w.points} required /></Do>)}
    </div></section>
  </>);
}
