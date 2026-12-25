import { Head, Table } from '@/features/portal/ui';
import { longDate } from '@/lib/dates';
import { read } from '@/lib/server/session';

interface R { day: string; visitors: number; leads: number; cardholders: number; chats: number }
export default async function Page() {
  const rows = await read<R[]>('admin', 'reports');
  return (<>
    <Head title="Reports" purpose="One row a day for the last 30 days: new visitors, leads, chats and cardholders. Practice records are left out." topics={['alerts']} />
    <Table rows={rows} rowKey={(r) => r.day} empty="No data yet." cols={[
      { label: 'Day', cell: (r) => longDate(r.day) }, { label: 'New visitors', cell: (r) => r.visitors }, { label: 'Leads', cell: (r) => r.leads }, { label: 'New cardholders', cell: (r) => r.cardholders }, { label: 'Chats', cell: (r) => r.chats }
    ]} />
  </>);
}
