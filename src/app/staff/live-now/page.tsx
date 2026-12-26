import Link from 'next/link';
import { Head, Table, Tiles, when } from '@/features/portal/ui';
import { pageName } from '@/features/portal/inbox';
import { read } from '@/lib/server/session';

interface L { visitors: Array<{ id: string; path: string | null; device: string | null; views: number; last_seen_at: string }>; chats: Array<{ id: string; path: string | null; ai: boolean; last_in_at: string | null }> }
export default async function Page() {
  const l = await read<L>('staff', 'live_now');
  return (<>
    <Head title="Live now" purpose="Who is on the site right now and which chats are open." more="Visitors show a short code, never a name." topics={['alerts', 'visitors']} />
    <Tiles items={[{ k: 'On the site now', v: l.visitors.length }, { k: 'Open chats', v: l.chats.length }]} />
    <h2>Visitors</h2>
    <Table rows={l.visitors} rowKey={(v) => v.id} empty="Nobody is on the site right now." cols={[
      { label: 'Visitor', cell: (v) => <span className="mono">{v.id.slice(0, 8)}</span> }, { label: 'Page', cell: (v) => pageName(v.path) }, { label: 'Device', cell: (v) => v.device ?? '' }, { label: 'Views', cell: (v) => v.views }, { label: 'Last seen', cell: (v) => when(v.last_seen_at) }
    ]} />
    <h2>Open chats</h2>
    <Table rows={l.chats} rowKey={(c) => c.id} empty="No open chats." cols={[
      { label: 'Page', cell: (c) => <Link href={`/staff/inbox?show=all&open=chat:${c.id}`}>{pageName(c.path, 'Chat')}</Link> }, { label: 'Answered by', cell: (c) => (c.ai ? 'AI first' : 'A person') }, { label: 'Last message', cell: (c) => (c.last_in_at ? when(c.last_in_at) : '') }
    ]} />
  </>);
}
