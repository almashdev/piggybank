import '@/styles/comms.css';
import { Do, Head, Tabs } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

export const metadata = { title: 'Staff alerts' };
interface Rule { event: string; label: string; role: string; email: boolean; push: boolean; telegram: boolean; quiet_from: number | null; quiet_to: number | null }
const ROLES: Array<[string, string]> = [['support', 'Support'], ['admin', 'Admin'], ['super_admin', 'Super admin']];
const CH = [['email', 'Email'], ['push', 'Push'], ['telegram', 'Telegram']] as const;
const hour = (h: number) => `${String(h).padStart(2, '0')}:00`;

export default async function Page({ searchParams }: { searchParams: Promise<{ role?: string }> }) {
  const [rules, sp] = await Promise.all([read<Rule[]>('admin', 'staff_alerts'), searchParams]);
  const role = ROLES.some(([r]) => r === sp.role) ? sp.role! : 'support';
  return (<>
    <Head title="Staff alerts" purpose="What each role hears about, and how. In quiet hours an alert waits as a to-do and is sent when they end. An alert always becomes a to-do, whatever is chosen here." />
    <Tabs base="/admin/alerts" name="role" value={role} options={ROLES} />
    <div className="alert-rules">{rules.filter((r) => r.role === role).map((r) => <section key={`${role}-${r.event}`} className="panel"><h2>{r.label}</h2>
      <Do tier="admin" name="staff_alert_set" path="/admin/alerts" set={{ event: r.event, role }} submit="Save" done={`Saved: ${r.label}.`} inline={false}>
        <div className="alert-rules__row">{CH.map(([c, n]) => <label key={c} className="row"><input type="hidden" name={`b:${c}`} value="false" /><input type="checkbox" role="switch" className="switch" name={`b:${c}`} value="true" defaultChecked={r[c]} /> <span>{n}</span></label>)}</div>
        <div className="alert-rules__row">{([['quiet_from', 'Quiet from', r.quiet_from], ['quiet_to', 'Quiet until', r.quiet_to]] as const).map(([k, l, v]) => <div key={k} className="field"><label className="label" htmlFor={`${r.event}-${k}`}>{l}</label>
          <select className="input" id={`${r.event}-${k}`} name={k} defaultValue={v ?? ''}><option value="">No quiet hours</option>{Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hour(h)}</option>)}</select></div>)}</div>
      </Do></section>)}</div>
    <p className="hint">Quiet hours are in Toronto time. Security codes and legal notices always go out at once.</p>
  </>);
}
