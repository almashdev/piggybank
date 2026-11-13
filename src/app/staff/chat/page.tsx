import Link from 'next/link';
import { Badge, Head, Table, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface C { id: string; status: string; ai: boolean; path: string | null; created_at: string; last_in_at: string | null; owner: string | null; last: string | null; waiting: boolean }
export default async function Page() {
  const rows = await read<C[]>('staff', 'chats');
  return (<>
    <Head title="Website chat" purpose="Chats from the website, waiting ones first. Your reply appears in the visitor's chat window within seconds. Once a person replies, the automatic assistant stays out of that chat." topics={['chat']} />
    <Table rows={rows} rowKey={(c) => c.id} empty="No website chats yet." cols={[
      { label: 'Last message', cell: (c) => <Link href={`/staff/chat/${c.id}`}>{c.last ? c.last.slice(0, 80) : 'Open chat'}</Link> },
      { label: 'Waiting', cell: (c) => (c.waiting ? <Badge s="urgent" /> : '') }, { label: 'Status', cell: (c) => <><Badge s={c.status} />{c.ai ? ' assistant answering' : ''}</> },
      { label: 'Answered by', cell: (c) => c.owner ?? '' }, { label: 'Page', cell: (c) => c.path ?? '' }, { label: 'Last in', cell: (c) => when(c.last_in_at) }]} />
  </>);
}
