import { at } from '@/features/card/format';
import { Badge, Do, Head } from '@/features/portal/ui';
import { isAdmin, read, requireStaff } from '@/lib/server/session';

// The team's townhall: when, the video link, the agenda, and the notes afterwards. Everyone reads it, an Admin writes it.
interface T { id: string; title: string; starts_at: string; link: string | null; agenda: string | null; notes: string | null; status: string }
const P = '/staff/townhall', DONE = 'Saved. The team sees it here.';
/** The value of a date field, in Toronto time. */
const local = (iso: string) => new Date(iso).toLocaleString('sv-SE', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).replace(' ', 'T');
function Fields({ t }: { t?: T }) {
  const k = t?.id ?? 'new';
  return (<>
    <div className="field"><label className="label" htmlFor={`tt-${k}`}>Title</label><input className="input" id={`tt-${k}`} name="title" defaultValue={t?.title} required minLength={3} maxLength={120} /></div>
    <div className="field"><label className="label" htmlFor={`ta-${k}`}>Day and time (Toronto time)</label><input className="input" id={`ta-${k}`} name="at" type="datetime-local" defaultValue={t ? local(t.starts_at) : undefined} required /></div>
    <div className="field"><label className="label" htmlFor={`tl-${k}`}>Video link</label><input className="input" id={`tl-${k}`} name="link" type="url" defaultValue={t?.link ?? ''} placeholder="https://" maxLength={400} /></div>
    <div className="field"><label className="label" htmlFor={`tg-${k}`}>Agenda, one point a line</label><textarea className="input" id={`tg-${k}`} name="agenda" rows={5} defaultValue={t?.agenda ?? ''} maxLength={6000} /></div>
    {t && <><div className="field"><label className="label" htmlFor={`tn-${k}`}>Notes: what was said and decided</label><textarea className="input" id={`tn-${k}`} name="notes" rows={6} defaultValue={t.notes ?? ''} maxLength={12000} /></div>
      <div className="field"><label className="label" htmlFor={`ts-${k}`}>Status</label><select className="input" id={`ts-${k}`} name="status" defaultValue={t.status}><option value="planned">Planned</option><option value="done">Done</option><option value="cancelled">Cancelled</option></select></div></>}
  </>);
}
export default async function Page() {
  const s = await requireStaff(P), rows = await read<T[]>('staff', 'townhalls'), admin = isAdmin(s), next = rows.filter((t) => t.status === 'planned'), past = rows.filter((t) => t.status !== 'planned');
  const one = (t: T) => (<article className="panel" key={t.id} data-row={t.id}><h2>{t.title}</h2><p className="tags"><Badge status={t.status} /><span>{at(t.starts_at)}, Toronto time</span></p>
    {t.status === 'planned' && <p className="acts">{t.link && <a className="btn btn--sm btn--primary" href={t.link} target="_blank" rel="noopener noreferrer">Join the call</a>}<a className="btn btn--sm" href={`${P}/calendar/${t.id}`} download>Add to calendar</a></p>}
    {t.agenda && <><h3>Agenda</h3><ul>{t.agenda.split('\n').filter((l) => l.trim()).map((l, i) => <li key={i}>{l.replace(/^[-*]\s*/, '')}</li>)}</ul></>}
    {t.notes && <><h3>Notes</h3><p className="prose-pre">{t.notes}</p></>}
    {admin && <details className="fold"><summary>{t.status === 'planned' ? 'Edit, or add the notes' : 'Edit'}</summary><Do tier="admin" name="townhall_save" path={P} set={{ id: t.id }} submit="Save" done={DONE} inline={false}><Fields t={t} /></Do></details>}</article>);
  return (<>
    <Head title="Townhall" purpose="The whole team in one call: what happened, what is next, and your questions." more="The notes stay here." />
    {next.length ? next.map(one) : <p className="empty">No townhall is planned.</p>}
    {admin && <details className="fold" open={!next.length}><summary>Plan a townhall</summary><div className="panel"><Do tier="admin" name="townhall_save" path={P} submit="Plan it" done={DONE} inline={false}><Fields /></Do></div></details>}
    {past.length > 0 && <><h2 className="h-sm">Earlier townhalls</h2>{past.map(one)}</>}
  </>);
}
