import { Badge, Do, Head, Table, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';
import { SCHEMA_MARKER } from '@/lib/schema-marker';

interface H { jobs: Array<{ job: string; at: string; ok: boolean; ms: number; error: string | null }>; owner_steps: Array<{ n: number; title: string; needed_for: string; how: string; done_at: string | null }>; schema: number; audit_chain_ok: boolean }
interface B { id: string; at: string; path: string | null; what: string; status: string; by: string | null }
const P = '/admin/health';
export default async function Page() {
  const [h, bugs] = await Promise.all([read<H>('admin', 'health'), read<B[]>('admin', 'bugs')]);
  return (<>
    <Head title="Health and owner steps" purpose="Background jobs, the steps only the owner can do, and bug reports from the team." topics={['alerts']}>
      <p>Site built for schema {Number(SCHEMA_MARKER)}, database at {h.schema}. Audit log chain: {h.audit_chain_ok ? 'intact' : 'BROKEN'}.</p></Head>
    <h2>Background jobs</h2>
    <Table rows={h.jobs} rowKey={(j) => j.job} empty="No job has run yet. The minute tick starts with the server." cols={[{ label: 'Job', cell: (j) => j.job }, { label: 'Last run', cell: (j) => when(j.at) }, { label: 'Result', cell: (j) => <Badge s={j.ok ? 'ok' : 'failed'} /> }, { label: 'Took', cell: (j) => `${j.ms} ms` }, { label: 'Problem', cell: (j) => j.error ?? '' }]} />
    <h2>Owner steps</h2>
    <Table rows={h.owner_steps} rowKey={(s) => String(s.n)} empty="" cols={[{ label: 'Step', cell: (s) => <strong>{s.title}</strong> }, { label: 'For', cell: (s) => s.needed_for }, { label: 'What to do', cell: (s) => s.how },
      { label: 'Done', cell: (s) => (s.done_at ? <>{when(s.done_at)} <Do tier="admin" name="owner_step_done" path={P} set={{ n: s.n, done: false }} submit="Undo" /></> : <Do tier="admin" name="owner_step_done" path={P} set={{ n: s.n, done: true }} submit="Mark done" />) }]} />
    <h2>Bug reports</h2>
    <Table rows={bugs} rowKey={(b) => b.id} empty="No bug reports." cols={[{ label: 'When', cell: (b) => when(b.at) }, { label: 'By', cell: (b) => b.by ?? '' }, { label: 'Page', cell: (b) => b.path ?? '' }, { label: 'What', cell: (b) => b.what },
      { label: 'Status', cell: (b) => <Do tier="admin" name="bug_set_status" path={P} set={{ id: b.id }} submit="Set"><select className="input" name="status" aria-label="Status" defaultValue={b.status}><option>open</option><option>fixed</option><option>closed</option></select></Do> }]} />
  </>);
}
