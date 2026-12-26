import { Row } from '../../ui/ui';
import { when } from '../../admin-form';
import { label } from '../../staff';
import { Page, Section, rd } from './kit';

const DID: Record<string, string> = { row_insert: 'Added', row_update: 'Changed', row_delete: 'Removed' };
interface A { chain_ok: boolean; rows: Array<{ id: number; at: string; action: string; target_kind: string | null; target_id: string | null; actor: string | null }> }
export function AdminAudit() {
  return <Page load={() => rd<A>('audit')} empty={{ title: 'Nothing yet.' }} blocks={(a) => [
    { id: 'chain', node: <Section title="Audit log" hint="Every sign-in, refusal and sensitive change. The log is append only and each row is chained to the one before it."><Row title={a.chain_ok ? 'The chain verifies: no row was changed or removed.' : 'The chain does not verify. A row was changed or removed outside the app.'} /></Section> },
    ...a.rows.map((r) => ({ id: String(r.id), find: `${r.actor ?? ''} ${r.action} ${r.target_kind ?? ''} ${r.target_id ?? ''}`,
      node: <Row title={DID[r.action] ?? label(r.action)} detail={`${r.actor ?? 'The site'}${[r.target_kind, r.target_id].filter(Boolean).length ? `, on ${[(r.target_kind ?? '').replace(/_/g, ' '), r.target_id].filter(Boolean).join(' ')}` : ''}`} trailing={when(r.at)} /> }))]} />;
}
