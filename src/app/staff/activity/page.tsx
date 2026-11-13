import Link from 'next/link';
import { Head, Table, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface A { at: string; kind: string; summary: string; url: string | null; actor: string | null }
export default async function Page() {
  const rows = await read<A[]>('staff', 'activity');
  return (<>
    <Head title="Activity" purpose="What happened, and who did it." topics={['activity']} />
    <Table rows={rows} rowKey={(a) => a.at + a.kind + a.summary} empty="Nothing has happened yet." cols={[
      { label: 'When', cell: (a) => when(a.at) }, { label: 'What', cell: (a) => (a.url ? <Link href={a.url}>{a.summary}</Link> : a.summary) }, { label: 'Who', cell: (a) => a.actor ?? 'The site' }
    ]} />
  </>);
}
