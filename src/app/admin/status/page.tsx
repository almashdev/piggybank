import Link from 'next/link';
import { Do, Head, Table, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';
import { label } from '@/features/card/format';

export const metadata = { title: 'Status page' };
interface S { components: Array<{ key: string; name: string; status: string; uptime_90d: number | null }>; open: Array<{ id: string; component: string; title: string; status: string; impact: string; auto: boolean; started_at: string }> }
export default async function Page() {
  const s = await read<S>('staff', 'card_status');
  return (<>
    <Head title="Status page" purpose="What the public status page shows. Write updates here." more="Checks run every minute and open or close incidents by themselves. /a_incident in the bot writes an update too." topics={['status']}><p><Link href="/status">Open the public page</Link></p></Head>
    <Table rows={s.components} rowKey={(c) => c.key} empty="No components." cols={[{ label: 'Component', cell: (c) => c.name }, { label: 'Now', cell: (c) => (c.status === 'unknown' ? (c.uptime_90d === null ? 'Not checked yet' : 'No recent check') : label(c.status)) }, { label: '90 days', cell: (c) => (c.uptime_90d === null ? 'no checks yet' : `${c.uptime_90d}%`) }]} />
    <section className="panel"><h2>Open incidents</h2>
      {!s.open.length && <p className="empty">No open incidents.</p>}
      {s.open.map((i) => <Do key={i.id} name="card_incident_update" path="/admin/status" set={{ id: i.id }} submit="Post update" done="Posted." inline={false}>
        <h3>{i.title}</h3><p className="hint">{i.component} · {i.impact} · {label(i.status)}{i.auto ? ' · opened by the checks' : ''} · {when(i.started_at)}</p>
        <label className="label" htmlFor={`st-${i.id}`}>Status</label><select className="input" id={`st-${i.id}`} name="status" defaultValue={i.status}><option value="investigating">Investigating</option><option value="identified">Identified</option><option value="monitoring">Monitoring</option><option value="resolved">Resolved</option></select>
        <label className="label" htmlFor={`bd-${i.id}`}>Update (public)</label><textarea className="input" id={`bd-${i.id}`} name="body" required maxLength={1000} /></Do>)}</section>
    <section className="panel"><h2>Open an incident</h2>
      <Do name="card_incident_open" path="/admin/status" submit="Open incident" done="Opened. It is on the public page now." inline={false}>
        <label className="label" htmlFor="comp">Component</label><select className="input" id="comp" name="component" required>{s.components.map((c) => <option key={c.key} value={c.key}>{c.name}</option>)}</select>
        <label className="label" htmlFor="imp">Impact</label><select className="input" id="imp" name="impact"><option value="minor">Minor</option><option value="major">Major</option></select>
        <label className="label" htmlFor="ttl">Title (public)</label><input className="input" id="ttl" name="title" required maxLength={120} />
        <label className="label" htmlFor="bdy">First update (public)</label><textarea className="input" id="bdy" name="body" required maxLength={1000} /></Do></section>
  </>);
}
