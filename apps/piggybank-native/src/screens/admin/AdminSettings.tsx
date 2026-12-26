import { useState } from 'react';
import { P } from '../../ui/ui';
import { door } from '../../session';
import { groupName, settingField, type Setting } from '../../admin-form';
import { Form, Page, Section, rd } from './kit';

interface W { kind: string; points: number; label: string }
interface Rule { template: string; label: string | null; default: 'now' | 'digest' | 'off'; mine: 'now' | 'digest' | 'off' | null; locked: boolean }
const WORD = { now: 'At once', digest: 'Daily email', off: 'Off' } as const;
const EXTRA: Array<[string, string]> = [['_emails', 'Emails to Admins'], ['_interest', 'Lead interest points']];
// Settings: one group at a time as on the site (the filter picks it), a search over every group, each setting saved by itself and
// written to the audit log. The Admin's email rules and the lead interest points are the last two groups.
export function AdminSettings({ group: asked, q }: { group?: string; q?: string }) {
  const [picked, setGroup] = useState<string | null>(asked ?? null);
  const [groups, setGroups] = useState<string[]>([]);
  const known = (g: string | null) => (g && (groups.includes(g) || EXTRA.some(([k]) => k === g)) ? g : null), group = known(picked) ?? groups[0] ?? '';
  return <Page search={q} load={async () => { const [a, b, c] = await Promise.all([rd<Setting[]>('settings'), rd<W[]>('signal_weights'), rd<Rule[]>('email_rules')]); if (!a.ok) return a; if (!b.ok) return b; if (!c.ok) return c; setGroups([...new Set(a.data.map((r) => r.grp))]); return { ok: true as const, data: { rows: a.data, weights: b.data, rules: c.data } }; }}
    empty={{ title: 'No setting matches. Try one word, for example fee or bot.' }}
    filter={{ title: 'Group', options: [...groups.map((g): [string, string] => [g, groupName(g)]), ...EXTRA], value: group, onChange: setGroup }}
    blocks={({ rows, weights, rules }, reload) => [
      { id: 'intro', find: '', node: <Section title="Settings" hint="Wording, switches and limits. Every change is in the audit log. A setting that moves money or guards it waits for a second Admin first (Cards, Approvals). Search looks in every group." /> },
      ...rows.map((r) => ({ id: `s-${r.key}`, away: r.grp !== group, find: `${r.label} ${r.key} ${r.key.replace(/_/g, ' ')} ${r.grp}`, node: (
        <Section title={r.label} hint={r.grp === group ? undefined : groupName(r.grp)}>
          {typeof r.waiting === 'string' ? <P>{`Waiting for a second Admin: ${r.waiting}`}</P> : null}
          <Form fields={[{ ...settingField(r), label: 'Value' }]} name="setting_set" set={{ key: r.key }} submit="Save" reset={false} onDone={reload} /></Section>) })),
      { id: 'rules-h', away: group !== '_emails', find: 'emails to admins', node: <Section title="Emails to Admins" hint={`Staff emails to you come in one daily email at 07:00, except those you choose to get at once (at most 3 an hour; more wait for the daily email). Security codes, legal notices, pay and receipts always come at once. Everything still shows in the bell.${rules.length ? '' : ' No staff emails yet.'}`} /> },
      ...rules.map((r) => { const name = r.label ?? r.template.replace(/^staff_/, '').replace(/_/g, ' '); return { id: `rule-${r.template}`, away: group !== '_emails', find: `${name} emails`, node: (
        <Section title={name} hint={r.locked ? 'Always at once' : undefined}>
          {r.locked ? null : <Form fields={[{ key: 'mode', label: 'How it comes', kind: 'select', options: [['', `Default (${WORD[r.default]})`], ['now', WORD.now], ['digest', WORD.digest], ['off', WORD.off]], init: r.mine ?? '' }]} call={(p) => door.do('admin', 'email_rule_set', { template: r.template, mode: p.mode || null })} submit="Save" reset={false} onDone={reload} />}
        </Section>) }; }),
      { id: 'w-h', away: group !== '_interest', find: 'lead interest points', node: <Section title="Lead interest points" hint="Points per action. The newest three of each kind count, and each loses half its worth after the hours set in Leads. Hot at 60, warm at 30." /> },
      ...weights.map((w) => ({ id: `w-${w.kind}`, away: group !== '_interest', find: `${w.label} lead interest points`, node: <Section title={w.label}><Form fields={[{ key: 'points', label: 'Points', kind: 'digits', as: 'n', required: true, min: 0, max: 100, init: String(w.points) }]} name="signal_weight_set" set={{ kind: w.kind }} submit="Save" reset={false} onDone={reload} /></Section> }))]} />;
}
