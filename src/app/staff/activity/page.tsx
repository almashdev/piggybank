import Link from 'next/link';
import { Head, Table, when } from '@/features/portal/ui';
import { isAdmin, read, requireStaff } from '@/lib/server/session';

interface A { at: string; kind: string; summary: string; url: string | null; actor: string | null }
export default async function Page() {
  const [me, rows] = await Promise.all([requireStaff('/staff/activity'), read<A[]>('staff', 'activity')]);
  // a page this person may not open is no link
  const opens = (url: string | null) => url && (isAdmin(me) || !url.startsWith('/admin')) ? url : null;
  return (<>
    <Head title="Activity" purpose="What happened, and who did it." topics={['activity']} />
    <Table rows={rows} rowKey={(a) => a.at + a.kind + a.summary} empty="Nothing has happened yet." cols={[
      { label: 'When', cell: (a) => when(a.at) }, { label: 'What', cell: (a) => (opens(a.url) ? <Link href={a.url!}>{a.summary}</Link> : a.summary) }, { label: 'Who', cell: (a) => a.actor ?? 'The site' }
    ]} />
  </>);
}
