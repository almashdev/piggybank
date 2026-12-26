import Link from 'next/link';
import { Badge, Cards, Do, Head, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface R { id: string; rating: number; body: string; status: string; created_at: string; reply: string | null; business: string; cardholder_id: string; is_test: boolean }
const P = '/staff/reviews';
export default async function Page() {
  const rows = await read<R[]>('staff', 'reviews');
  return (<>
    <Head title="Reviews" purpose="Reviews from cardholders with a paid order. Read each one, then publish or hide it." more="The words and the stars stay as the person wrote them, and every review comes from a cardholder. A review from a test account never shows on the site." topics={['reviews']} />
    {rows.length === 0 && <p className="empty">No reviews yet. Cardholders are asked by email a few days after an order is paid.</p>}
    <Cards id="reviews">{rows.map((r) => <section className="panel" key={r.id}>
      <h2><span className="stars" aria-label={`${r.rating} out of 5 stars`}>{'★'.repeat(r.rating)}{'☆'.repeat(5 - r.rating)}</span> <Badge status={r.status === 'published' ? 'ok' : r.status === 'hidden' ? 'off' : 'new'} />{r.is_test ? ' test account' : ''}</h2>
      <p>{r.body}</p><p className="hint">{r.business} · {when(r.created_at)} · <Link href={`/staff/cardholders/${r.cardholder_id}`}>the cardholder</Link></p>
      {r.reply && <p className="bubble bubble--out">{r.reply}<small>Public reply</small></p>}
      <div className="row">{r.status !== 'published' && <Do name="review_set" path={P} set={{ id: r.id, status: 'published' }} submit="Publish" done="Published." />}
        {r.status !== 'hidden' && <Do name="review_set" path={P} set={{ id: r.id, status: 'hidden' }} submit="Hide" done="Hidden." />}</div>
      <Do name="review_set" path={P} set={{ id: r.id }} submit="Save public reply" done="Saved."><label className="fl"><span>Public reply</span><input className="input" name="reply" maxLength={1000} required /></label></Do>
    </section>)}</Cards>
  </>);
}
