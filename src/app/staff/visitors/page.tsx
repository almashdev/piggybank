import Link from 'next/link';
import '@almash/kit/live-map/live-map.css';
import { WORLD } from '@almash/kit/live-map';
import { LiveMap } from '@almash/kit/live-map/LiveMap';
import { Badge, Head, Table, when } from '@/features/portal/ui';
import { read, requireStaff } from '@/lib/server/session';
import { settled } from '@/lib/settle';
import { liveMap } from '@/server/live-map';

interface V { rows: Array<{ id: string; last_seen_at: string; last_path: string | null; first_path: string | null; referrer: string | null; device: string | null; views: number; live: boolean; lead_id: string | null; bot_clicks: number }> }
export default async function Page() {
  const me = await requireStaff('/staff/visitors');
  const [v, map] = await Promise.all([read<V>('staff', 'visitors'), settled(liveMap.read({ id: me.staff_id, role: me.role, aal: me.aal }), 'live map')]);
  return (<>
    <Head title="Visitors" purpose="Who is on the site now and what they looked at. No names: a visitor is a random id until they become a lead." topics={['visitors']} />
    <LiveMap endpoint="/api/staff/live-map" initial={map.value} home={WORLD} homeCountry="" words={{ order: 'New customer', leads: 'Leads and new customers' }} />
    <h2 style={{ marginTop: 32 }}>Visits</h2>
    <Table rows={v.rows} rowKey={(r) => r.id} empty="No visits recorded yet." cols={[
      { label: 'Visitor', cell: (r) => <>{r.live && <Badge s="active" />} <span className="mono">{r.id.slice(0, 8)}</span></> },
      { label: 'Last page', cell: (r) => r.last_path }, { label: 'Landed on', cell: (r) => r.first_path }, { label: 'Came from', cell: (r) => r.referrer || 'Direct' },
      { label: 'Device', cell: (r) => r.device }, { label: 'Views', cell: (r) => r.views }, { label: 'Bot clicks', cell: (r) => r.bot_clicks },
      { label: 'Lead', cell: (r) => (r.lead_id ? <Link href={`/staff/leads/${r.lead_id}`}>Open</Link> : '') }, { label: 'Last seen', cell: (r) => when(r.last_seen_at) }
    ]} />
  </>);
}
