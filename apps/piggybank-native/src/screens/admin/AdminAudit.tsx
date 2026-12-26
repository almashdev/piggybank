import { Row } from '../../ui/ui';
import { auditWords, when } from '../../admin-form';
import { Page, Section, rd } from './kit';

interface A { chain_ok: boolean; rows: Array<{ id: number; at: string; action: string; target_kind: string | null; target_id: string | null; actor: string | null }> }
export function AdminAudit() {
  return <Page load={() => rd<A>('audit')} empty={{ title: 'Nothing yet.' }} blocks={(a) => [
    { id: 'chain', node: <Section title="Audit log" hint="Every sign-in, refusal and sensitive change. The log is append only and each row is chained to the one before it."><Row title={a.chain_ok ? 'The chain verifies: no row was changed or removed.' : 'The chain does not verify. A row was changed or removed outside the app.'} /></Section> },
    ...a.rows.map((r) => { const { did, on } = auditWords(r); return { id: String(r.id), find: `${r.actor ?? 'The site'} ${did} ${on}`, node: <Row title={did} detail={`${r.actor ?? 'The site'}${on ? `, on ${on}` : ''}`} trailing={when(r.at)} /> }; })]} />;
}
