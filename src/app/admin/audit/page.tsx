import { Head, Table, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';
import { auditWords } from '@/features/card/format';

interface A { chain_ok: boolean; rows: Array<{ id: number; at: string; action: string; target_kind: string | null; target_id: string | null; actor: string | null }> }
export default async function Page() {
  const a = await read<A>('admin', 'audit');
  return (<>
    <Head title="Audit log" purpose="Every sign-in, refusal and sensitive change." more="The log is append only and each row is chained to the one before it." >
      <p className={a.chain_ok ? 'ok-note' : 'alert'}>{a.chain_ok ? 'The chain verifies: no row was changed or removed.' : 'The chain does not verify. A row was changed or removed outside the app.'}</p></Head>
    <Table rows={a.rows} rowKey={(r) => String(r.id)} empty="Nothing yet." cols={[{ label: 'When', cell: (r) => when(r.at) }, { label: 'Who', cell: (r) => r.actor ?? 'The site' }, { label: 'Action', cell: (r) => auditWords(r).did }, { label: 'On', cell: (r) => auditWords(r).on }]} />
  </>);
}
