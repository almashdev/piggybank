import { useState } from 'react';
import { type FieldDef } from '../../admin-form';
import { Form, Page, Section, rd } from './kit';

interface Rule { event: string; label: string; role: string; email: boolean; push: boolean; telegram: boolean; quiet_from: number | null; quiet_to: number | null }
const ROLES: Array<[string, string]> = [['support', 'Support'], ['admin', 'Admin'], ['super_admin', 'Super admin']];
const HOURS: Array<[string, string]> = [['', 'No quiet hours'], ...Array.from({ length: 24 }, (_, h) => [String(h), `${String(h).padStart(2, '0')}:00`] as [string, string])];
const onOff = (key: string, label: string, v: boolean): FieldDef => ({ key, label, kind: 'select', as: 'j', options: [['true', 'On'], ['false', 'Off']], init: String(v) });
// Staff alerts by role: which alert reaches which role, by email, push or Telegram, and the quiet hours, as on the site.
export function AdminAlerts() {
  const [role, setRole] = useState('support');
  return <Page load={() => rd<Rule[]>('staff_alerts')} empty={{ title: 'No alerts.' }} filter={{ title: 'Role', options: ROLES, value: role, onChange: setRole }}
    blocks={(rules, reload) => [
      { id: 'intro', node: <Section title="Staff alerts" hint="What each role hears about, and how. In quiet hours (Toronto time) an alert waits and is sent when they end. It is always a to-do too." /> },
      ...rules.filter((r) => r.role === role).map((r) => ({ id: `${role}-${r.event}`, find: r.label, node: (
        <Section title={r.label}><Form fields={[onOff('email', 'Email', r.email), onOff('push', 'Push', r.push), onOff('telegram', 'Telegram', r.telegram),
          { key: 'quiet_from', label: 'Quiet from', kind: 'select', options: HOURS, init: String(r.quiet_from ?? '') }, { key: 'quiet_to', label: 'Quiet until', kind: 'select', options: HOURS, init: String(r.quiet_to ?? '') }]}
          name="staff_alert_set" set={{ event: r.event, role }} submit="Save" done="Saved." onDone={reload} /></Section>) }))]} />;
}
