import Link from 'next/link';
import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ActionForm } from '@/components/client';
import { SkelCard } from '@/components/Skeleton';
import { getHolder, hGet, type Holder } from '@/server/account';
import { cardAct } from '@/server/actions/card';
import { publicSettings } from '@/server/public';
import { FileUpload } from '@/features/card/client';
import { Fold, Footer, Op, Section } from '@/features/card/ui';
import { at, day, label, usd } from '@/features/card/format';

export const metadata = { title: 'Help' };
interface Case { id: string; number: string; type: string; reason: string; restricted: string; needs: string; status: string; first_reply_due: string; decision_due: string; first_reply_at: string | null; decision: string | null; return_cents: number | null; return_status: string; created_at: string }
interface Disp { id: string; number: number; reason: string; status: string; amount_cents: number; deadline_at: string; created_at: string; merchant: string; files: number; events: Array<{ status: string; note: string; at: string }> }
interface Ev { id: string; label: string; type: string; bytes: number; at: string }
interface Thread { hours: number; waiting_since: string | null; reply_by: string | null; messages: Array<{ at: string; who: 'you' | 'us' | 'system'; body: string; by: string | null; case: string | null; case_id: string | null; photos: Array<{ id: string; type: string }> }> }
const P = '/account/cases';
export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  return (<><h1>Help</h1><Suspense fallback={<SkelCard />}><Body h={h} /></Suspense><Footer /></>);
}
// a private file with its own permission check, so the image optimizer cannot fetch it
// eslint-disable-next-line @next/next/no-img-element
const Photo = ({ id }: { id: string }) => <img src={`/account/support/${id}`} alt="The photo you sent" loading="lazy" />;
async function Body({ h }: { h: Holder }) {
  const [t, cases, disputes, s] = await Promise.all([hGet<Thread>(h, 'thread'), hGet<Case[]>(h, 'cases'), hGet<Disp[]>(h, 'disputes'), publicSettings()]);
  const files = new Map(await Promise.all(disputes.filter((d) => d.files > 0).map(async (d) => [d.id, await hGet<Ev[]>(h, 'dispute_evidence', { id: d.id })] as const)));
  const maxMb = Number(s.card_evidence_max_mb) || 10, open = cases.filter((k) => k.status !== 'closed'), closed = cases.filter((k) => k.status === 'closed');
  const restricting = open.find((k) => k.restricted && !/^nothing/i.test(k.restricted));
  return (<>
    {restricting && <p className="alert" role="status">Case {restricting.number}: {restricting.restricted} What we need: {restricting.needs}</p>}
    <div className="card">
      <Fold title="Where is my top-up?"><p><Link href="/account/topup">Top up</Link> shows each transfer step by step. Sent on the wrong network? There is a form for it on the same page.</p></Fold>
      <Fold title="Why was my payment declined?"><p>Open the payment in <Link href="/account/transactions?status=declined">Payments</Link>: it names the reason and the fix. <Link href="/account/cards#check">Will it work?</Link> checks a price before you pay.</p></Fold>
      <Fold title="I lost my card"><p>Freeze it in <Link href="/account/cards">Cards</Link> right now: one tap, no PIN. Then end it there if it is gone.</p></Fold>
    </div>
    <Section title="Talk to a person"><div className="card">
      <p className="muted">{t.reply_by ? `Your first reply comes by ${at(t.reply_by)}.` : `A person replies within ${t.hours} hours, here and by email.`}</p>
      {t.messages.length > 0 && <div className="thread" role="log" aria-label="Messages" tabIndex={0}>{t.messages.map((m, i) => <div key={i} className={`bubble${m.who === 'us' ? ' bubble--us' : m.who === 'system' ? ' bubble--system' : ''}`}>{m.body}
        {m.photos.map((f) => <a key={f.id} href={`/account/support/${f.id}`}>{f.type === 'application/pdf' ? 'The PDF you sent' : <Photo id={f.id} />}</a>)}
        <small>{m.who === 'you' ? 'You' : m.who === 'us' ? `${m.by ?? 'PiggyBank'}, PiggyBank Support` : 'PiggyBank'} · {at(m.at)}{m.case ? ` · ${m.case}` : ''}</small></div>)}</div>}
      {!h.view_as && <div style={{ marginTop: 16 }}><ActionForm action={cardAct} submit="Send to support"><Op op="support_send" path={P} />
        {open.length > 0 && <div className="field"><label className="label" htmlFor="about">About</label><select className="input" id="about" name="case" defaultValue={open.find((k) => k.status === 'waiting_on_you')?.id ?? ''}><option value="">A question</option>{open.map((k) => <option key={k.id} value={k.id}>Case {k.number}</option>)}</select></div>}
        <div className="field"><label className="label" htmlFor="sup">Your message</label><textarea className="input" id="sup" name="body" required maxLength={4000} enterKeyHint="send" /></div></ActionForm>
        <div style={{ marginTop: 16 }}><Fold title="Send a photo"><FileUpload to="/account/support" id="photo" maxMb={maxMb} title="Photo or PDF" submit="Send the photo"><div className="field"><label className="label" htmlFor="photo-note">What does it show? (optional)</label><input className="input" id="photo-note" name="body" maxLength={500} /></div>
          <p className="hint">Leave out card numbers, codes and PINs.</p></FileUpload></Fold></div></div>}
      <p className="hint">Support never messages you first and never asks for your PIN or card details.</p></div></Section>
    {cases.length > 0 && <Section title="Your cases" id="cases">{[...open, ...closed].map((k) => <article key={k.id} className="panel">
      <div className="between"><h3 style={{ margin: 0 }}>{k.number}: {label(k.type)}</h3><span className={`badge${k.status === 'waiting_on_you' ? ' badge--new' : k.status === 'closed' ? '' : ' badge--active'}`}>{k.status === 'waiting_on_you' ? 'Waiting for you' : label(k.status)}</span></div>
      <dl className="kv" style={{ marginTop: 12 }}><dt>Opened</dt><dd>{at(k.created_at)}</dd><dt>Restricted</dt><dd>{k.restricted}</dd><dt>We need</dt><dd>{k.needs}</dd>
        <dt>First reply</dt><dd>{k.first_reply_at ? `Sent ${at(k.first_reply_at)}` : `By ${at(k.first_reply_due)}`}</dd><dt>Decision</dt><dd>{k.decision ?? `By ${day(k.decision_due)}`}</dd>
        {k.return_cents ? <><dt>Balance return</dt><dd>{usd(k.return_cents)}: {k.return_status === 'paid' ? 'sent' : 'being sent'}</dd></> : null}</dl></article>)}</Section>}
    <Section title="Disputes" id="disputes">
      {disputes.length ? disputes.map((d) => <article key={d.id} className="panel">
        <div className="between"><h3 style={{ margin: 0 }}>{usd(d.amount_cents)} at {d.merchant}</h3><span className="badge">{label(d.status)}</span></div><p className="hint">{label(d.reason)} · opened {day(d.created_at)}</p>
        <ul className="plain">{d.events.map((e, i) => <li key={i}>{e.note}<small className="hint" style={{ display: 'block' }}>{at(e.at)}</small></li>)}</ul>
        {(files.get(d.id) ?? []).length > 0 && <ul className="plain" aria-label="Your files">{(files.get(d.id) ?? []).map((f) => <li key={f.id}><a href={`/account/evidence/${f.id}`}>{f.label}</a> <small className="hint">{Math.max(1, Math.round(f.bytes / 1024))} KB · {day(f.at)}</small></li>)}</ul>}
        {!h.view_as && ['submitted', 'sent', 'merchant_response'].includes(d.status) && <Fold title="Add evidence"><FileUpload to="/account/evidence" id={`ev-${d.id}`} maxMb={maxMb} title="Receipt, chat or tracking page" submit="Add the file" set={{ id: d.id }}><div className="field"><label className="label" htmlFor={`evl-${d.id}`}>What is it? (optional)</label><input className="input" id={`evl-${d.id}`} name="label" maxLength={80} /></div></FileUpload></Fold>}
        {!h.view_as && d.status === 'submitted' && <div style={{ marginTop: 12 }}><ActionForm action={cardAct} submit="Withdraw the dispute" className="inline" quiet><Op op="dispute_withdraw" path={P} set={{ id: d.id }} /></ActionForm></div>}
      </article>) : <p className="muted">No disputes. Start one from a payment in <Link href="/account/transactions">Payments</Link>. They are free.</p>}
    </Section>
    <p className="hint" style={{ marginTop: 28 }}>If we or the card issuer ever restrict your account, you see it here at once: what is restricted, why, what we need, and when you hear back. A person decides within 5 business days, or writes to you with the reason it takes longer. Your remaining balance goes back to you unless a legal order stops it.</p>
  </>);
}
