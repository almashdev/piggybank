import Link from 'next/link';
import { Badge, Head, Table, Tabs, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface Chat { chat_id: string; username: string | null; first_name: string | null; status: string; lead_id: string | null; last_in_at: string | null; unanswered: boolean; last_body: string | null }
export default async function Page({ searchParams }: { searchParams: Promise<{ show?: string }> }) {
  const show = (await searchParams).show ?? 'open';
  const rows = await read<Chat[]>('staff', 'inbox', { show });
  return (<>
    <Head title="Telegram inbox" purpose="Every chat with the bot. Chats waiting for a reply are first." topics={['inbox']} />
    <Tabs base="/staff/inbox" name="show" value={show} options={[['open', 'Open'], ['all', 'All']]} />
    <Table rows={rows} rowKey={(c) => c.chat_id} empty="No chats yet. They appear when someone writes to the bot." cols={[
      { label: 'Person', cell: (c) => <Link href={`/staff/inbox/${c.chat_id}`}>{c.username ? `@${c.username}` : c.first_name || 'Telegram user'}</Link> },
      { label: 'Waiting', cell: (c) => (c.unanswered ? <Badge s="urgent" /> : c.status !== 'open' ? <Badge s={c.status} /> : 'Answered') },
      { label: 'Last message', cell: (c) => c.last_body }, { label: 'Last in', cell: (c) => when(c.last_in_at) }
    ]} />
  </>);
}
