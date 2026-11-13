import Link from 'next/link';
import { Badge, Head, Table, Tiles, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface V { live: number; today: number; rows: Array<{ id: string; last_seen_at: string; last_path: string | null; first_path: string | null; referrer: string | null; device: string | null; views: number; live: boolean; lead_id: string | null; bot_clicks: number }> }
export default async function Page() {
  const v = await read<V>('staff', 'visitors');
  return (<>
    <Head title="Visitors" purpose="Who is on the site now and what they looked at. No names: a visitor is a random id until they become a lead." topics={['visitors']} />
    <Tiles items={[{ k: 'On the site now', v: v.live }, { k: 'Today', v: v.today }]} />
    <Table rows={v.rows} rowKey={(r) => r.id} empty="No visits recorded yet." cols={[
      { label: 'Visitor', cell: (r) => <>{r.live && <Badge s="active" />} <span className="mono">{r.id.slice(0, 8)}</span></> },
      { label: 'Last page', cell: (r) => r.last_path }, { label: 'Landed on', cell: (r) => r.first_path }, { label: 'Came from', cell: (r) => r.referrer || 'Direct' },
      { label: 'Device', cell: (r) => r.device }, { label: 'Views', cell: (r) => r.views }, { label: 'Bot clicks', cell: (r) => r.bot_clicks },
      { label: 'Lead', cell: (r) => (r.lead_id ? <Link href={`/staff/leads/${r.lead_id}`}>Open</Link> : '') }, { label: 'Last seen', cell: (r) => when(r.last_seen_at) }
    ]} />
  </>);
}
