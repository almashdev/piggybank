import { door } from '../../session';
import { when, type FieldDef } from '../../admin-form';
import { Form, Page, Section, rd } from './kit';

interface Row { key: string; value: unknown; label: string; grp: string; kind: string; updated_at: string }
interface W { kind: string; points: number; label: string }
interface Rule { template: string; label: string | null; default: 'now' | 'digest' | 'off'; mine: 'now' | 'digest' | 'off' | null; locked: boolean }
const WORD = { now: 'At once', digest: 'Daily email', off: 'Off' } as const;
const fieldOf = (r: Row): FieldDef => {
  const base = { key: 'value', label: r.label };
  if (r.kind === 'switch') return { ...base, kind: 'select', as: 'j', options: [['true', 'On'], ['false', 'Off']], init: String(r.value === true) };
  if (r.kind === 'number') return { ...base, kind: 'digits', as: 'n', required: true, init: String(Number(r.value)) };
  if (r.kind === 'longtext') return { ...base, kind: 'long', init: String(r.value ?? '') };
  return { ...base, kind: r.kind === 'url' ? 'url' : 'text', init: String(r.value ?? '') };
};
// Settings: wording, switches and limits, saved one at a time and written to the audit log, then the Admin's email rules
// and the lead intent points, as on the site.
export function AdminSettings() {
  return <Page load={async () => { const [a, b, c] = await Promise.all([rd<Row[]>('settings'), rd<W[]>('signal_weights'), rd<Rule[]>('email_rules')]); if (!a.ok) return a; if (!b.ok) return b; if (!c.ok) return c; return { ok: true as const, data: { rows: a.data, weights: b.data, rules: c.data } }; }}
    empty={{ title: 'No settings' }}
    blocks={({ rows, weights, rules }, reload) => [
      { id: 'intro', node: <Section title="Settings" hint="Wording, switches and limits. Each change is saved at once and written to the audit log." /> },
      { id: 'rules-h', node: <Section title="Emails to you" hint="Staff emails to an Admin come in one daily email at 07:00, except those you choose to get at once (at most 3 an hour; more wait for the daily email). Security codes, legal notices, pay and receipts always come at once. Everything still shows in the bell." /> },
      ...(rules.length === 0 ? [{ id: 'norules', node: <Section title="No staff emails yet." /> }] : rules.map((r) => ({ id: `rule-${r.template}`, find: r.label ?? r.template, node: (
        <Section title={r.label ?? r.template.replace(/^staff_/, '').replace(/_/g, ' ')} hint={r.locked ? 'Always at once' : undefined}>
          {r.locked ? null : <Form fields={[{ key: 'mode', label: 'How it comes', kind: 'select', options: [['', `Default (${WORD[r.default]})`], ['now', WORD.now], ['digest', WORD.digest], ['off', WORD.off]], init: r.mine ?? '' }]} call={(p) => door.do('admin', 'email_rule_set', { template: r.template, mode: p.mode || null })} submit="Save" reset={false} onDone={reload} />}
        </Section>) }))),
      ...[...new Set(rows.map((r) => r.grp))].flatMap((g) => [
        { id: `g-${g}`, find: g, node: <Section title={g.charAt(0).toUpperCase() + g.slice(1)} /> },
        ...rows.filter((r) => r.grp === g).map((r) => ({ id: `s-${r.key}`, find: `${r.label} ${g}`, node: <Section title={r.label} hint={r.kind === 'longtext' ? `Saved ${when(r.updated_at)}` : undefined}><Form fields={[fieldOf(r)]} name="setting_set" set={{ key: r.key }} submit="Save" reset={false} onDone={reload} /></Section> }))]),
      { id: 'w-h', node: <Section title="Lead intent points" hint="Points per action. Each action counts at most 3 times in 7 days. Hot at 60, warm at 30." /> },
      ...weights.map((w) => ({ id: `w-${w.kind}`, find: w.label, node: <Section title={w.label}><Form fields={[{ key: 'points', label: 'Points', kind: 'digits', as: 'n', required: true, min: 0, max: 100, init: String(w.points) }]} name="signal_weight_set" set={{ kind: w.kind }} submit="Save" reset={false} onDone={reload} /></Section> }))]} />;
}
