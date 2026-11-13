import Link from 'next/link';
import { Badge, Do, Head, Table, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface A { id: string; code: string; tier: string; title: string; body: string | null; url: string; created_at: string; seen: boolean }
export default async function Page() {
  const rows = await read<A[]>('staff', 'alerts');
  return (<>
    <Head title="Alerts" purpose="What the site noticed: hot leads, waiting chats, failed jobs. Newest first." topics={['alerts']}>
      <Do name="alerts_seen" path="/staff/alerts" submit="Mark all as seen" /></Head>
    <Table rows={rows} rowKey={(a) => a.id} empty="No alerts." cols={[
      { label: 'Alert', cell: (a) => <Link href={a.url}>{a.seen ? a.title : <strong>{a.title}</strong>}</Link> }, { label: 'Detail', cell: (a) => a.body },
      { label: 'Level', cell: (a) => <Badge s={a.tier} /> }, { label: 'When', cell: (a) => when(a.created_at) }
    ]} />
  </>);
}
