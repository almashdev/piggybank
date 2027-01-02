import { Head, Table, when } from '@/features/portal/ui';
import { roleWords } from '@/features/growth/role';
import { read } from '@/lib/server/session';

interface Row { name: string; role: string; roles: string[]; engagement: string; signed_at: string | null; version: string }
export default async function Page() {
  const rows = await read<Row[]>('admin', 'agreements');
  return (<>
    <Head title="Staff agreements" purpose="Who has signed the current staff agreement." more="The academy stays closed to a team member until they sign. Change the version in Settings to ask everyone to sign again." />
    <Table rows={rows} rowKey={(r) => r.name + r.role} empty="No team members yet." cols={[{ label: 'Name', cell: (r) => r.name }, { label: 'Role', cell: (r) => roleWords(r) }, { label: 'Engagement', cell: (r) => r.engagement },
      { label: 'Signed', cell: (r) => (r.signed_at ? `${when(r.signed_at)} (version ${r.version})` : 'Not yet') }]} />
  </>);
}
