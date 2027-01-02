import { ActionForm } from '@/components/client';
import { at } from '@/features/card/format';
import { Badge, Do, Head, Table, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';
import { cancelInterview, saveInterview } from '@/server/actions/team';

interface C { postings: Array<{ id: string; slug: string; title: string; team: string | null; location: string; kind: string; summary: string; body: string; status: string }>;
  applications: Array<{ id: string; title: string; name: string; email: string; telegram: string | null; link: string | null; note: string | null; status: string; created_at: string }>; synced_at: string | null }
interface I { id: string; application: string; name: string; title: string; starts_at: string; minutes: number; place: string; with: string | null; status: string; notes: string | null; result: string | null }
const P = '/admin/careers';
const local = (iso: string) => new Date(iso).toLocaleString('sv-SE', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(' ', 'T');
/** Invite to an interview, or move one: the person gets the time by email. */
const Meet = ({ app, i }: { app: string; i?: I }) => { const k = i?.id ?? app; return (<ActionForm action={saveInterview} submit={i ? 'Send the new time' : 'Send the invitation'}>
  <input type="hidden" name={i ? 'id' : 'application'} value={k} />
  <div className="field"><label className="label" htmlFor={`ia-${k}`}>Day and time (Toronto time)</label><input className="input" id={`ia-${k}`} name="at" type="datetime-local" required defaultValue={i ? local(i.starts_at) : undefined} /></div>
  <div className="field"><label className="label" htmlFor={`im-${k}`}>Minutes</label><input className="input" id={`im-${k}`} name="minutes" type="number" min={10} max={240} required defaultValue={i?.minutes ?? 30} /></div>
  <div className="field"><label className="label" htmlFor={`ip-${k}`}>Video link or place</label><input className="input" id={`ip-${k}`} name="place" required minLength={3} maxLength={300} defaultValue={i?.place} /></div></ActionForm>); };
const Fields = ({ j }: { j?: C['postings'][number] }) => (<>
  {!j && <div className="field"><label className="label">Short name in the link (small letters, digits and -)<input className="input" name="slug" required pattern="[a-z0-9\-]{3,80}" placeholder="support-agent" /></label></div>}
  <div className="field"><label className="label">Title<input className="input" name="title" required maxLength={120} defaultValue={j?.title} /></label></div>
  <div className="row"><label className="label">Team<input className="input" name="team" defaultValue={j?.team ?? ''} /></label><label className="label">Location<input className="input" name="location" defaultValue={j?.location ?? 'Remote'} /></label><label className="label">Kind<input className="input" name="kind" defaultValue={j?.kind ?? 'Full time'} /></label></div>
  <div className="field"><label className="label">Summary (20 to 300 characters, no pay figures)<input className="input" name="summary" required minLength={20} maxLength={300} defaultValue={j?.summary} /></label></div>
  <div className="field"><label className="label">Full text<textarea className="input" name="body" maxLength={8000} defaultValue={j?.body} /></label></div>
  <label className="label">Status <select className="input" name="status" defaultValue={j?.status ?? 'draft'}><option>draft</option><option>open</option><option>closed</option></select></label>
</>);
export default async function Page() {
  const [c, meets] = await Promise.all([read<C>('admin', 'careers'), read<I[]>('admin', 'interviews')]), next = meets.filter((i) => i.status === 'planned'), past = meets.filter((i) => i.status !== 'planned');
  return (<>
    <Head title="Careers" purpose="Roles on the careers page and in the careers feed, and the applications." more="Pay is never written in a posting: tell applicants directly." topics={['todos']} >
      <p className="hint">Open roles also show on the company careers page.</p></Head>
    <h2 className="h-sm">Interviews</h2>
    {next.length === 0 && <p className="empty">No interview is planned. Invite someone from the applications below.</p>}
    {next.map((i) => <section className="panel" key={i.id}><h2>{i.name}</h2><p className="tags"><Badge status={i.title} /><span>{at(i.starts_at)}, Toronto time, {i.minutes} minutes</span></p><p>{/^https:\/\/\S+$/.test(i.place) ? <a href={i.place} target="_blank" rel="noopener noreferrer">{i.place}</a> : i.place}</p>
      <p className="acts"><a className="btn btn--sm" href={`${P}/calendar/${i.id}`} download>Add to calendar</a></p>
      <Do tier="admin" name="interview_result" path={P} set={{ id: i.id }} submit="Save the result" done="Result saved." inline={false}>
        <div className="field"><label className="label" htmlFor={`in-${i.id}`}>Notes</label><textarea className="input" id={`in-${i.id}`} name="notes" maxLength={4000} rows={4} /></div>
        <div className="field"><label className="label" htmlFor={`ir-${i.id}`}>Result</label><select className="input" id={`ir-${i.id}`} name="result" required defaultValue=""><option value="" disabled>Choose</option><option value="yes">Yes, go on with them</option><option value="maybe">Maybe</option><option value="no">No</option></select></div></Do>
      <details className="fold"><summary>Move or cancel it</summary><Meet app={i.application} i={i} /><div className="acts"><ActionForm action={cancelInterview} submit="Cancel the interview" className="inline" small><input type="hidden" name="id" value={i.id} /></ActionForm></div></details></section>)}
    {past.length > 0 && <details className="fold"><summary>Earlier interviews ({past.length})</summary><Table rows={past} rowKey={(i) => i.id} empty="" cols={[{ label: 'Name', cell: (i) => i.name }, { label: 'Role', cell: (i) => i.title }, { label: 'When', cell: (i) => at(i.starts_at) }, { label: 'Result', cell: (i) => <Badge status={i.result ?? i.status} /> }, { label: 'Notes', cell: (i) => i.notes ?? '' }]} /></details>}
    <h2 className="h-sm">Roles</h2>
    <details className="fold"><summary>Add a role</summary><section className="panel"><Do tier="admin" name="job_posting_save" path={P} submit="Save role" inline={false}><Fields /></Do></section></details>
    {c.postings.map((j) => <details className="panel" key={j.id}><summary><strong>{j.title}</strong> <Badge status={j.status} /></summary><Do tier="admin" name="job_posting_save" path={P} set={{ id: j.id }} submit="Save changes" inline={false}><Fields j={j} /></Do></details>)}
    <h2 className="h-sm">Applications</h2>
    <Table rows={c.applications} rowKey={(a) => a.id} empty="No applications yet." cols={[{ label: 'Role', cell: (a) => a.title }, { label: 'Name', cell: (a) => a.name }, { label: 'Email', cell: (a) => <a href={`mailto:${a.email}`}>{a.email}</a> },
      { label: 'Telegram', cell: (a) => a.telegram ?? '' }, { label: 'Note', cell: (a) => a.note ?? '' }, { label: 'When', cell: (a) => when(a.created_at) },
      { label: 'Status', cell: (a) => <Do tier="admin" name="job_application_set" path={P} set={{ id: a.id }} submit="Set"><select className="input" name="status" aria-label="Status" defaultValue={a.status}>{['new', 'reviewing', 'interview', 'offer', 'hired', 'declined'].map((s) => <option key={s}>{s}</option>)}</select></Do> },
      { label: 'Interview', cell: (a) => (next.some((i) => i.application === a.id) ? 'Planned' : ['hired', 'declined'].includes(a.status) ? '' : <details className="confirm"><summary className="btn btn--sm">Invite</summary><div className="confirm__box"><Meet app={a.id} /></div></details>) }]} />
  </>);
}
