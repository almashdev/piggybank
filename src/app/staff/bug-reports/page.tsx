import Link from 'next/link';
import { notFound } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { BUG_SEVERITY_LABEL, BUG_STATUS_LABEL } from '@almash/kit/src/bug-report/server.ts';
import { Head, Table, when } from '@/features/portal/ui';
import { call } from '@/lib/db/repo';
import { isAdmin, read, requireStaff } from '@/lib/server/session';

type Log = { at: string; kind: string; msg: string; status?: number };
type Row = { id: string; number: string; status: keyof typeof BUG_STATUS_LABEL; severity: keyof typeof BUG_SEVERITY_LABEL; page_path: string; happened: string; created_at: string; reporter: { name: string } | null;
  expected?: string | null; steps?: string | null; context?: Record<string, unknown>; client_logs?: Log[]; screenshots?: Array<{ path: string }>; admin_notes?: string | null; fixed_in?: string | null };
interface Old { id: string; at: string; path: string | null; what: string; status: 'open' | 'fixed' | 'closed' }
const OLD = { open: 'Open', fixed: 'Fixed', closed: 'Closed' } as const;

// Report a bug (0054, kit bug-report): an Admin sees every report and sets its status; everyone else sees their own.
// ?id= opens one. Reports sent before 0054 stay listed below ("Earlier reports").
export default async function Page({ searchParams }: { searchParams: Promise<{ id?: string }> }) {
  const sp = await searchParams;
  const s = await requireStaff('/staff/bug-reports');
  const admin = isAdmin(s);
  if (sp.id) {
    if (!/^[0-9a-f-]{36}$/.test(sp.id)) notFound();
    const b = await call<Row>('staff_call', { p_sid: s.sid, p_fn: 'bug_reports_read', p: { id: sp.id } }).catch(() => null);
    if (!b) notFound();
    async function save(fd: FormData) {
      'use server';
      const st = await requireStaff('/staff/bug-reports');
      await call('staff_call', { p_sid: st.sid, p_fn: 'bug_report_update', p: { id: String(fd.get('id')), status: String(fd.get('status')), note: String(fd.get('note') ?? ''), fixed_in: String(fd.get('fixed_in') ?? '') } });
      revalidatePath('/staff/bug-reports');
    }
    return (<>
      <Head title={`${b.number}: ${BUG_STATUS_LABEL[b.status]}`} purpose={`${BUG_SEVERITY_LABEL[b.severity]}, from ${b.reporter?.name ?? 'staff'}, ${when(b.created_at)}, on ${b.page_path}`} />
      <p><Link href="/staff/bug-reports">All bug reports</Link></p>
      <div className="panel stack">
        <p style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{b.happened}</p>
        {b.expected ? <p><b>Expected:</b> {b.expected}</p> : null}
        {b.steps ? <pre style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{b.steps}</pre> : null}
        {b.screenshots?.length ? <div>{b.screenshots.map((_, n) => (
          <a key={n} href={`/api/bug-report?id=${b.id}&n=${n}`} target="_blank" rel="noreferrer">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/api/bug-report?id=${b.id}&n=${n}`} alt={`Picture ${n + 1} of ${b.number}`} loading="lazy" style={{ maxWidth: 256, maxHeight: 192, objectFit: 'contain', marginRight: 8 }} /></a>
        ))}</div> : null}
      </div>
      <h2>Last errors in the browser</h2>
      <Table rows={b.client_logs ?? []} rowKey={(l) => `${l.at}${l.msg}`} empty="None were recorded." cols={[{ label: 'When', cell: (l) => when(l.at) }, { label: 'Kind', cell: (l) => `${l.kind}${l.status ? ` ${l.status}` : ''}` }, { label: 'Message', cell: (l) => l.msg }]} />
      <h2>Browser</h2>
      <pre className="hint" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{JSON.stringify(b.context ?? {}, null, 2)}</pre>
      {admin ? <form action={save} className="panel stack">
        <input type="hidden" name="id" value={b.id} />
        <div className="field"><label className="label" htmlFor="br-status">Status</label><select className="input" id="br-status" name="status" defaultValue={b.status} data-guide="bug-report-status">{Object.entries(BUG_STATUS_LABEL).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        <div className="field"><label className="label" htmlFor="br-note">Notes</label><textarea className="input" id="br-note" name="note" defaultValue={b.admin_notes ?? ''} maxLength={8000} /></div>
        <div className="field"><label className="label" htmlFor="br-fixed">Fixed in</label><input className="input" id="br-fixed" type="text" name="fixed_in" maxLength={40} defaultValue={b.fixed_in ?? ''} /></div>
        <div><button type="submit" className="btn btn--primary" data-guide="bug-report-save">Save</button></div>
      </form> : null}
    </>);
  }
  const [r, old] = await Promise.all([call<{ reports: Row[] }>('staff_call', { p_sid: s.sid, p_fn: 'bug_reports_read', p: {} }), read<Old[]>('staff', 'bugs_mine')]);
  return (<>
    <Head title="Bug reports" purpose={admin ? 'Everything staff sent with Report a bug, newest first.' : 'The bugs you reported, newest first, and where each one stands.'} topics={['todos']} />
    <Table rows={r.reports} rowKey={(b) => b.id} empty="No bug reports yet." cols={[
      { label: 'Report', cell: (b) => <Link href={`/staff/bug-reports?id=${b.id}`} data-guide="bug-report-row">{b.number}</Link> },
      { label: 'How bad', cell: (b) => BUG_SEVERITY_LABEL[b.severity] }, { label: 'What happened', cell: (b) => b.happened }, { label: 'Status', cell: (b) => BUG_STATUS_LABEL[b.status] }, { label: 'Sent', cell: (b) => when(b.created_at) }
    ]} />
    {old.length ? (<>
      <h2>Earlier reports</h2>
      <Table rows={old} rowKey={(b) => b.id} empty="" cols={[{ label: 'Sent', cell: (b) => when(b.at) }, { label: 'Page', cell: (b) => b.path ?? '' }, { label: 'What happened', cell: (b) => b.what }, { label: 'Status', cell: (b) => OLD[b.status] }]} />
    </>) : null}
  </>);
}
