import Link from 'next/link';
import { Badge, Do, Head, Table, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';
import { longDate } from '@/lib/dates';
import { SCHEMA_MARKER } from '@/lib/schema-marker';

interface Job { job: string; at: string; ok: boolean; ms: number; error: string | null; worked_at: string | null; did: number | null }
interface H { jobs: Job[]; owner_steps: Array<{ n: number; title: string; needed_for: string; how: string; done_at: string | null }>; schema: number; audit_chain_ok: boolean; slow_pages: { day: string; pages: Array<{ route: string; ms: number; openings: number }> } | null; page_walk: { night: string; pages: number; ms: number; finished_at: string | null; faults: Array<{ path: string; kind: string; target: string; detail: string; first_at: string }> } | null }
const P = '/admin/health';
const Jobs = ({ rows, empty }: { rows: Job[]; empty: string }) => <Table rows={rows} rowKey={(j) => j.job} empty={empty} cols={[{ label: 'Job', cell: (j) => j.job.replace(/_/g, ' ') }, { label: 'Last run', cell: (j) => when(j.at) }, { label: 'Last had work', cell: (j) => (j.worked_at ? `${when(j.worked_at)} (${j.did})` : '') }, { label: 'Result', cell: (j) => <Badge status={j.ok ? 'ok' : 'failed'} /> }, { label: 'Took', cell: (j) => `${j.ms} ms` }, { label: 'Problem', cell: (j) => j.error ?? '' }]} />;
export default async function Page() {
  const h = await read<H>('admin', 'health'), failed = h.jobs.filter((j) => !j.ok), open = h.owner_steps.filter((s) => !s.done_at), done = h.owner_steps.filter((s) => s.done_at);
  return (<>
    <Head title="Health and owner steps" purpose="Background jobs and the steps only the owner can do." more="Bug reports from the team have their own page." topics={['alerts']}>
      <p className="hint">Site built for schema {Number(SCHEMA_MARKER)}, database at {h.schema}. Audit log chain: {h.audit_chain_ok ? 'intact' : 'broken, look at the audit log now'}.</p>
      <p><Link className="btn btn--sm" href="/staff/bug-reports">Open bug reports</Link></p></Head>
    <h2>Background jobs</h2>
    {!h.jobs.length ? <p className="empty">No job has run yet. Jobs start within a minute of the server.</p> : failed.length ? <><p className="alert">{failed.length === 1 ? '1 job failed' : `${failed.length} jobs failed`} on the last run. Each one tries again by itself.</p><Jobs rows={failed} empty="" /></> : <p className="ok-note">All {h.jobs.length} jobs ran well.</p>}
    {h.jobs.length > 0 && <details className="fold"><summary>Every job ({h.jobs.length})</summary><Jobs rows={h.jobs} empty="" /></details>}
    {h.slow_pages && h.slow_pages.pages.length > 0 && <><h2 id="slow">Slow team pages</h2><Table rows={h.slow_pages.pages} rowKey={(x) => x.route} empty="" cols={[{ label: 'Page', cell: (x) => x.route }, { label: 'A quarter took longer than', cell: (x) => `${(x.ms / 1000).toFixed(1)} seconds` }, { label: 'Opened', cell: (x) => `${x.openings} times` }]} /></>}
    <h2 id="walk">Public pages at night</h2>
    {!h.page_walk ? <p className="empty">The site has not walked its public pages yet. It does so each night after 02:00, Toronto time.</p> : <>
      <p className="hint">{longDate(h.page_walk.night)}: {h.page_walk.pages} pages looked at{h.page_walk.pages ? `, ${h.page_walk.ms} ms each on average` : ''}{h.page_walk.finished_at ? '.' : '. The walk was not finished.'}</p>
      {h.page_walk.faults.length ? <Table rows={h.page_walk.faults} rowKey={(f) => f.path + f.kind + f.target} empty="" cols={[{ label: 'Page', cell: (f) => <a href={f.path} target="_blank" rel="noopener noreferrer">{f.path}</a> }, { label: 'Problem', cell: (f) => f.target ? `${f.detail}: ${f.target}` : f.detail }, { label: 'Since', cell: (f) => when(f.first_at) }]} /> : <p className="ok-note">No page has a problem.</p>}</>}
    <h2 id="steps">Owner steps</h2>
    <Table rows={open} rowKey={(s) => String(s.n)} empty="Every owner step is done." cols={[{ label: 'Step', cell: (s) => <strong>{s.title}</strong> }, { label: 'For', cell: (s) => s.needed_for }, { label: 'What to do', cell: (s) => s.how }, { label: 'Done', cell: (s) => <Do tier="admin" name="owner_step_done" path={P} set={{ n: s.n, done: true }} submit="Mark done" done="Marked done." /> }]} />
    {done.length > 0 && <details className="fold"><summary>Done ({done.length})</summary><Table rows={done} rowKey={(s) => String(s.n)} empty="" cols={[{ label: 'Step', cell: (s) => s.title }, { label: 'Done', cell: (s) => when(s.done_at) }, { label: 'Undo', cell: (s) => <Do tier="admin" name="owner_step_done" path={P} set={{ n: s.n, done: false }} submit="Undo" done="Open again." /> }]} /></details>}
  </>);
}
