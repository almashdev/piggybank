import Link from 'next/link';
import { Badge, Do, Head, Tabs, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';
import { future, label, usd } from '@/features/card/format';

export const metadata = { title: 'Disputes' };
interface D { id: string; number: number; holder: string; reason: string; details: string; status: string; amount_cents: number; merchant: string; deadline_at: string | null; created_at: string; events: Array<{ status: string; note: string; at: string }> | null; files: Array<{ id: string; label: string; type: string; bytes: number; at: string }> | null }
const OPEN = ['submitted', 'sent', 'merchant_response'];
export default async function Page({ searchParams }: { searchParams: Promise<{ id?: string; status?: string }> }) {
  const sp = await searchParams, status = sp.id ? '-' : sp.status ?? 'open', all = await read<D[]>('staff', 'card_disputes');
  const rows = all.filter((d) => (sp.id ? d.id === sp.id : status === 'all' ? true : status === 'done' ? !OPEN.includes(d.status) : OPEN.includes(d.status)));
  return (<>
    <Head title="Disputes" purpose="Card disputes: always free for the cardholder, with no credit while open." more="Money goes back only on a win: the card network event credits it." topics={['cases']} />
    <Tabs base="/staff/disputes" name="status" value={status} options={[['open', 'Open'], ['done', 'Finished'], ['all', 'All']]} />
    {!rows.length && <p className="empty">{sp.id ? 'There is no dispute at this address. Choose Open to see every open dispute.' : 'No disputes here.'}</p>}
    {rows.map((d) => <article key={d.id} className="panel case">
      <h2><Link href={`/staff/disputes?id=${d.id}`}>Dispute {d.number}</Link> · {usd(d.amount_cents)} at {d.merchant}</h2>
      <p className="tags"><Badge status={d.status} />{d.status === 'submitted' && d.deadline_at && !future(d.deadline_at) && <Badge status="late" />}</p>
      <p className="hint">{label(d.reason)} · opened {when(d.created_at)}{d.deadline_at ? ` · deadline ${when(d.deadline_at)}` : ''} · <Link href={`/staff/cardholders/${d.holder}`}>open the cardholder</Link></p>
      {d.details && <p>{d.details}</p>}
      <ol className="steps">{(d.events ?? []).map((e, i) => <li key={i}><strong>{label(e.status)}</strong> {e.note} <small className="hint">{when(e.at)}</small></li>)}</ol>
      {(d.files ?? []).length > 0 && <><h3>Evidence</h3><ul>{d.files!.map((f) => <li key={f.id}><a href={`/staff/evidence/${f.id}`}>{f.label}</a> <small className="hint">{f.type === 'application/pdf' ? 'PDF' : 'Image'}, {Math.max(1, Math.round(f.bytes / 1024))} KB, {when(f.at)}</small></li>)}</ul><p className="hint">Opening a file is recorded in the audit log.</p></>}
      {OPEN.includes(d.status) && <Do name="card_dispute_note" path="/staff/disputes" set={{ id: d.id }} submit="Update" done="Updated. The person is told." inline={false}>
        <label className="label" htmlFor={`s-${d.id}`}>Status</label><select className="input" id={`s-${d.id}`} name="status" defaultValue={d.status} data-guide="dispute-status"><option value="submitted">Submitted</option><option value="sent">Sent to the network</option><option value="merchant_response">Merchant answered</option><option value="lost">Lost</option></select>
        <label className="label" htmlFor={`t-${d.id}`}>Note the person sees</label><input className="input" id={`t-${d.id}`} name="note" required minLength={3} maxLength={400} data-guide="dispute-note" /></Do>}
    </article>)}
  </>);
}
