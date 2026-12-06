import '@almash/kit/src/learn/learn.css';
import { AdminEmailRules, type EmailRuleRow } from '@almash/kit/src/ui/AdminEmailRules.tsx';
import { Do, Head, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';
import { emailRuleSet } from '@/server/actions/heal';

interface Row { key: string; value: unknown; label: string; grp: string; kind: string; updated_at: string }
interface W { kind: string; points: number; label: string }
export default async function Page() {
  const [rows, weights, emailRules] = await Promise.all([read<Row[]>('admin', 'settings'), read<W[]>('admin', 'signal_weights'), read<EmailRuleRow[]>('admin', 'email_rules')]);
  const groups = [...new Set(rows.map((r) => r.grp))];
  return (<>
    <Head title="Settings" purpose="Wording, switches and limits. Each change is saved at once and written to the audit log." topics={['settings']} />
    <AdminEmailRules rows={emailRules} set={emailRuleSet} />
    {groups.map((g) => <section className="panel" key={g}><h2>{g.charAt(0).toUpperCase() + g.slice(1)}</h2><div className="stack">
      {rows.filter((r) => r.grp === g).map((r) => (
        <Do key={r.key} tier="admin" name="setting_set" path="/admin/settings" set={{ key: r.key }} submit="Save" inline={r.kind !== 'longtext'}>
          <label className="label" htmlFor={`s-${r.key}`}>{r.label}</label>
          {r.kind === 'switch' ? <select className="input" id={`s-${r.key}`} name="j:value" defaultValue={String(r.value === true)}><option value="true">On</option><option value="false">Off</option></select>
            : r.kind === 'number' ? <input className="input" id={`s-${r.key}`} name="n:value" type="number" defaultValue={Number(r.value)} required />
            : r.kind === 'longtext' ? <><textarea className="input" id={`s-${r.key}`} name="value" defaultValue={String(r.value ?? '')} maxLength={4000} /><span className="hint">Saved {when(r.updated_at)}</span></>
            : <input className="input" id={`s-${r.key}`} name="value" defaultValue={String(r.value ?? '')} maxLength={4000} type={r.kind === 'url' ? 'url' : 'text'} />}
        </Do>))}
    </div></section>)}
    <section className="panel"><h2>Lead intent points</h2><p className="hint">Points per action. Each action counts at most 3 times in 7 days. Hot at 60, warm at 30.</p><div className="stack">
      {weights.map((w) => <Do key={w.kind} tier="admin" name="signal_weight_set" path="/admin/settings" set={{ kind: w.kind }} submit="Save"><label className="label" htmlFor={`w-${w.kind}`}>{w.label}</label><input className="input" id={`w-${w.kind}`} name="n:points" type="number" min={0} max={100} defaultValue={w.points} required /></Do>)}
    </div></section>
  </>);
}
