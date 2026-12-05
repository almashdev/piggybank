import Link from 'next/link';
import { Head, Table, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface B { id: string; at: string; path: string | null; what: string; status: 'open' | 'fixed' | 'closed' }
const STATUS = { open: 'Open', fixed: 'Fixed', closed: 'Closed' } as const;
export default async function Page() {
  const rows = await read<B[]>('staff', 'bugs_mine');
  return (<>
    <Head title="My bug reports" purpose="The reports you sent and whether an admin has fixed each one." topics={['todos']} />
    <p><Link href="/staff/bug">Report a new bug</Link></p>
    <Table rows={rows} rowKey={(b) => b.id} empty="You have not reported anything." cols={[
      { label: 'Sent', cell: (b) => when(b.at) }, { label: 'Page', cell: (b) => b.path ?? '' }, { label: 'What happened', cell: (b) => b.what }, { label: 'Status', cell: (b) => STATUS[b.status] }
    ]} />
  </>);
}
