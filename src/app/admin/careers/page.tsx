import { Badge, Do, Head, Table, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface C { postings: Array<{ id: string; slug: string; title: string; team: string | null; location: string; kind: string; summary: string; body: string; status: string }>;
  applications: Array<{ id: string; title: string; name: string; email: string; telegram: string | null; link: string | null; note: string | null; status: string; created_at: string }>; synced_at: string | null }
const P = '/admin/careers';
const Fields = ({ j }: { j?: C['postings'][number] }) => (<>
  {!j && <div className="field"><label className="label">Address slug<input className="input" name="slug" required pattern="[a-z0-9-]{3,80}" placeholder="support-agent" /></label></div>}
  <div className="field"><label className="label">Title<input className="input" name="title" required maxLength={120} defaultValue={j?.title} /></label></div>
  <div className="row"><label className="label">Team<input className="input" name="team" defaultValue={j?.team ?? ''} /></label><label className="label">Location<input className="input" name="location" defaultValue={j?.location ?? 'Remote'} /></label><label className="label">Kind<input className="input" name="kind" defaultValue={j?.kind ?? 'Full time'} /></label></div>
  <div className="field"><label className="label">Summary (20 to 300 characters, no pay figures)<input className="input" name="summary" required minLength={20} maxLength={300} defaultValue={j?.summary} /></label></div>
  <div className="field"><label className="label">Full text<textarea className="input" name="body" maxLength={8000} defaultValue={j?.body} /></label></div>
  <label className="label">Status <select className="input" name="status" defaultValue={j?.status ?? 'draft'}><option>draft</option><option>open</option><option>closed</option></select></label>
</>);
export default async function Page() {
  const c = await read<C>('admin', 'careers');
  return (<>
    <Head title="Careers" purpose="Roles shown on the careers page and in the careers feed, and the applications that came in. Pay is never written in a posting: tell applicants directly." topics={['todos']} >
      <p className="hint">Feed for the central careers page: /careers/feed.json. {c.synced_at ? `Last pushed ${when(c.synced_at)}.` : 'Push is off until a sync address is configured on the server.'}</p></Head>
    <section className="panel"><h2>New role</h2><Do tier="admin" name="job_posting_save" path={P} submit="Save role" inline={false}><Fields /></Do></section>
    {c.postings.map((j) => <details className="panel" key={j.id}><summary><strong>{j.title}</strong> <Badge s={j.status} /></summary><Do tier="admin" name="job_posting_save" path={P} set={{ id: j.id }} submit="Save changes" inline={false}><Fields j={j} /></Do></details>)}
    <h2>Applications</h2>
    <Table rows={c.applications} rowKey={(a) => a.id} empty="No applications yet." cols={[{ label: 'Role', cell: (a) => a.title }, { label: 'Name', cell: (a) => a.name }, { label: 'Email', cell: (a) => <a href={`mailto:${a.email}`}>{a.email}</a> },
      { label: 'Telegram', cell: (a) => a.telegram ?? '' }, { label: 'Note', cell: (a) => a.note ?? '' }, { label: 'When', cell: (a) => when(a.created_at) },
      { label: 'Status', cell: (a) => <Do tier="admin" name="job_application_set" path={P} set={{ id: a.id }} submit="Set"><select className="input" name="status" aria-label="Status" defaultValue={a.status}>{['new', 'reviewing', 'interview', 'offer', 'hired', 'declined'].map((s) => <option key={s}>{s}</option>)}</select></Do> }]} />
  </>);
}
