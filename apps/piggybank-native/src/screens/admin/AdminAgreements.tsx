import { Row } from '../../ui/ui';
import { when } from '../../admin-form';
import { roleWords } from '../../growthRole';
import { Page, Section, rd } from './kit';

interface R { name: string; role: string; roles?: string[]; engagement: string; signed_at: string | null; version: string }
export function AdminAgreements() {
  return <Page load={() => rd<R[]>('agreements')} empty={{ title: 'No team members yet.' }} blocks={(rows) => [
    { id: 'intro', node: <Section title="Staff agreements" hint="Who has signed the current staff agreement. The academy stays closed to a team member until they sign. Change the version in Settings to ask everyone to sign again." /> },
    ...rows.map((r) => ({ id: r.name + r.role, find: `${r.name} ${r.role}`, node: <Row title={r.name} detail={`${roleWords(r)}, ${r.engagement}`} trailing={r.signed_at ? `${when(r.signed_at)} (version ${r.version})` : 'Not yet'} /> }))]} />;
}
