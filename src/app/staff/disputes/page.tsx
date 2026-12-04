import Link from 'next/link';
import { Do, Head, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';
import { label, usd } from '@/features/card/format';

export const metadata = { title: 'Disputes' };
interface D { id: string; number: number; holder: string; reason: string; details: string; status: string; amount_cents: number; merchant: string; deadline_at: string; created_at: string; events: Array<{ status: string; note: string; at: string }>; files: Array<{ id: string; label: string; type: string; bytes: number; at: string }> }
export default async function Page() {
  const rows = await read<D[]>('staff', 'card_disputes');
  return (<>
    <Head title="Disputes" purpose="Card disputes. Always free for the cardholder; no credit while open; money back only on a win (the card network event credits it)." topics={['cases']} />
    {!rows.length && <p className="empty">No disputes yet.</p>}
    {rows.map((d) => <article key={d.id} className="panel" style={{ marginTop: 16 }}>
      <h2>#{d.number} · {usd(d.amount_cents)} at {d.merchant} · {label(d.status)}</h2>
      <p className="hint">{label(d.reason)} · opened {when(d.created_at)} · <Link href={`/staff/cardholders/${d.holder}`}>cardholder</Link></p>
      {d.details && <p>{d.details}</p>}
      <ol>{(d.events ?? []).map((e, i) => <li key={i}>{when(e.at)} · {label(e.status)}: {e.note}</li>)}</ol>
      {(d.files ?? []).length > 0 && <><h3>Evidence</h3><ul>{d.files.map((f) => <li key={f.id}><a href={`/staff/evidence/${f.id}`}>{f.label}</a> <small className="hint">{f.type === 'application/pdf' ? 'PDF' : 'Image'}, {Math.max(1, Math.round(f.bytes / 1024))} KB, {when(f.at)}</small></li>)}</ul><p className="hint">Opening a file is recorded in the audit log.</p></>}
      {['submitted', 'sent', 'merchant_response'].includes(d.status) && <Do name="card_dispute_note" path="/staff/disputes" set={{ id: d.id }} submit="Update" done="Updated. The person is told." inline={false}>
        <label className="label" htmlFor={`s-${d.id}`}>Status</label><select className="input" id={`s-${d.id}`} name="status" defaultValue={d.status}><option value="submitted">Submitted</option><option value="sent">Sent to the network</option><option value="merchant_response">Merchant answered</option><option value="lost">Lost</option></select>
        <label className="label" htmlFor={`t-${d.id}`}>Note the person sees</label><input className="input" id={`t-${d.id}`} name="note" required minLength={3} maxLength={400} /></Do>}
    </article>)}
  </>);
}
