import { redirect } from 'next/navigation';
import { Suspense } from 'react';
import { ActionForm } from '@/components/client';
import { SkelCard } from '@/components/Skeleton';
import { getHolder, hGet, type Holder } from '@/server/account';
import { cardAct } from '@/server/actions/card';
import { publicSettings } from '@/server/public';
import { EvidenceUpload } from '@/features/card/client';
import { CardNav, Empty, Footer, Section } from '@/features/card/ui';
import { at, day, label, usd } from '@/features/card/format';

export const metadata = { title: 'Help and cases' };
interface Case { id: string; number: string; type: string; reason: string; restricted: string; needs: string; status: string; first_reply_due: string; decision_due: string; first_reply_at: string | null; decision: string | null; outcome: string | null; return_cents: number | null; return_status: string; created_at: string; messages: Array<{ author: string; body: string; at: string; name: string | null }> }
interface Disp { id: string; number: number; reason: string; status: string; amount_cents: number; deadline_at: string; created_at: string; merchant: string; files: number; events: Array<{ status: string; note: string; at: string }> }
interface Ev { id: string; label: string; type: string; bytes: number; at: string }
export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  if (!h.terms_ok) redirect('/account');
  return (<><p className="kicker">Your account</p><h1>Help and cases</h1><CardNav here="/account/cases" /><Suspense fallback={<SkelCard />}><Body h={h} /></Suspense><Footer /></>);
}
async function Body({ h }: { h: Holder }) {
  const [cases, disputes, s] = await Promise.all([hGet<Case[]>(h, 'cases'), hGet<Disp[]>(h, 'disputes'), publicSettings()]);
  const files = new Map(await Promise.all(disputes.filter((d) => d.files > 0).map(async (d) => [d.id, await hGet<Ev[]>(h, 'dispute_evidence', { id: d.id })] as const)));
  const maxMb = Number(s.card_evidence_max_mb) || 10;
  return (<>
    <p className="muted">If we or the card issuer ever restrict your account, you see it here at once: what is restricted, why, what we need, and when you hear back. A person replies within 24 hours and decides within 5 business days, or writes to you with the reason it takes longer. Your remaining balance goes back to you unless a legal order stops it.</p>
    {!h.view_as && <Section title="Ask for help"><ActionForm action={cardAct} submit="Open a case"><input type="hidden" name="_op" value="support_open" /><input type="hidden" name="_path" value="/account/cases" />
      <div className="field"><label className="label" htmlFor="body">What do you need?</label><textarea className="input" id="body" name="body" required maxLength={4000} enterKeyHint="send" /></div></ActionForm>
      <p className="hint">Or message the bot with /support. Support never messages you first.</p></Section>}
    <Section title="Your cases">{cases.length ? cases.map((k) => <article key={k.id} className="panel" style={{ marginTop: 16 }}>
      <h3>{k.number} · {label(k.type)} · {label(k.status)}</h3>
      <dl className="kv"><dt>Reason</dt><dd>{label(k.reason)}</dd><dt>What is restricted</dt><dd>{k.restricted}</dd><dt>What we need</dt><dd>{k.needs}</dd>
        <dt>First reply</dt><dd>{k.first_reply_at ? `Replied ${at(k.first_reply_at)}` : `By ${at(k.first_reply_due)}`}</dd><dt>Decision</dt><dd>{k.decision ?? `By ${day(k.decision_due)}`}</dd>
        {k.return_cents ? <><dt>Balance return</dt><dd>{usd(k.return_cents)}: {k.return_status === 'paid' ? 'sent' : 'being sent'}</dd></> : null}</dl>
      <div role="log" aria-label={`Messages on ${k.number}`}>{k.messages.map((m, i) => <p key={i} className={`bubble${m.author === 'user' ? '' : ' bubble--out'}`}>{m.body}<small>{m.author === 'user' ? 'You' : m.author === 'agent' ? `${m.name ?? 'PiggyBank'} (PiggyBank Support)` : 'PiggyBank'} · {at(m.at)}</small></p>)}</div>
      {!h.view_as && k.status !== 'closed' && <ActionForm action={cardAct} submit="Reply"><input type="hidden" name="_op" value="case_reply" /><input type="hidden" name="_path" value="/account/cases" /><input type="hidden" name="id" value={k.id} />
        <div className="field"><label className="label" htmlFor={`r-${k.id}`}>Your reply</label><textarea className="input" id={`r-${k.id}`} name="body" required maxLength={4000} enterKeyHint="send" /></div></ActionForm>}
    </article>) : <Empty text="No cases. That is good news." />}</Section>
    <Section title="Disputes" id="disputes">
      <p className="hint">Disputes are free. The money comes back only if a dispute is won; there is no credit while it is open.</p>
      {disputes.length ? disputes.map((d) => <article key={d.id} className="panel" style={{ marginTop: 16 }}>
        <h3>{usd(d.amount_cents)} at {d.merchant} · {label(d.status)}</h3><p className="hint">{label(d.reason)} · opened {day(d.created_at)}</p>
        <ol>{d.events.map((e, i) => <li key={i}>{at(e.at)}: {e.note}</li>)}</ol>
        {(files.get(d.id) ?? []).length > 0 && <ul aria-label="Your files">{(files.get(d.id) ?? []).map((f) => <li key={f.id}><a href={`/account/evidence/${f.id}`}>{f.label}</a> <small className="hint">{Math.max(1, Math.round(f.bytes / 1024))} KB · {day(f.at)}</small></li>)}</ul>}
        {!h.view_as && ['submitted', 'sent', 'merchant_response'].includes(d.status) && <EvidenceUpload disputeId={d.id} maxMb={maxMb} />}
        {!h.view_as && d.status === 'submitted' && <ActionForm action={cardAct} submit="Withdraw the dispute" className="inline" small><input type="hidden" name="_op" value="dispute_withdraw" /><input type="hidden" name="_path" value="/account/cases" /><input type="hidden" name="id" value={d.id} /></ActionForm>}
      </article>) : <p className="muted">No disputes. Start one from a payment in Payments.</p>}
    </Section>
  </>);
}
