import { useEffect, useState } from 'react';
import { Button, Card, Empty, Field, H2, P } from '../../ui/ui';
import { acct, evidenceLimits } from '../../account-api';
import { useNav } from '../../nav';
import { Fold } from '../../ui/Fold';
import { FilePicks } from './FilePicks';
import { shareFile } from '../../share';
import { at, day, label, usd, type Case, type Disp, type Ev, type Limits } from '../../account';
import { Bubble, Hint, Kv, Page, Section, useRun } from './parts';
import { Acts } from '../../ui/readonly';

// Help: three quick answers, what is restricted and why, the time to a reply and a decision, case messages, disputes with their
// timeline and evidence files (photos, several at once, or a PDF), and opening a new case.
export function AccountCases() {
  return <Page title="Help" load={async () => { const [c, d, l] = await Promise.all([acct.cases(), acct.disputes(), evidenceLimits()]); return c.ok ? (d.ok ? { ok: true as const, data: { c: c.data, d: d.data, l } } : d) : c; }}>{({ c, d, l }, reload) => <Body cases={c} disputes={d} limits={l} reload={reload} />}</Page>;
}
function Body({ cases, disputes, limits, reload }: { cases: Case[]; disputes: Disp[]; limits: Limits; reload: () => Promise<void> }) {
  const nav = useNav();
  const answer = (title: string, text: string, go: string, name: string, params = {}) => <Fold title={title}>{(close) => <><P>{text}</P><Button title={go} onPress={() => { close(); nav.push(name, params); }} /></>}</Fold>;
  return (
    <>
      {answer('Where is my top-up?', 'Top up shows each transfer step by step. Sent on the wrong network? There is a form for it on the same page.', 'Open Top up', 'AccountTopup')}
      {answer('Why was my payment declined?', 'Open the payment in Payments: it names the reason and the fix. In Cards, Will it work? checks a price before you pay.', 'See declined payments', 'AccountTransactions', { status: 'declined' })}
      {answer('I lost my card', 'Freeze it in Cards right now: one tap, no PIN. Then end it there if it is gone.', 'Open Cards', 'AccountCards')}
      <Button title="Message the team" icon="chat" onPress={() => nav.push('Support')} />
      <Section title="Your cases">
        {cases.length ? cases.map((k) => <CaseCard key={k.id} k={k} reload={reload} />) : <Empty title="No cases" body="That is good news." />}
      </Section>
      <Section title="Disputes">
        <Hint>Disputes are free. The money comes back only if a dispute is won; there is no credit while it is open.</Hint>
        {disputes.length ? disputes.map((x) => <DisputeCard key={x.id} x={x} limits={limits} reload={reload} />) : <Hint>No disputes. Start one from a payment in Payments.</Hint>}
      </Section>
      <Hint>If we or the card issuer ever restrict your account, you see it here at once: what is restricted, why, what we need, and when you hear back. A person replies within 24 hours and decides within 5 business days, or writes to you with the reason it takes longer. Your remaining balance goes back to you unless a legal order stops it.</Hint>
    </>
  );
}
function CaseCard({ k, reload }: { k: Case; reload: () => Promise<void> }) {
  const [reply, setReply] = useState('');
  const { busy, run, note } = useRun(async () => { setReply(''); await reload(); });
  return (
    <Card>
      <H2>{`${k.number} · ${label(k.type)} · ${k.status === 'waiting_on_you' ? 'Waiting for you' : label(k.status)}`}</H2>
      <Kv rows={[['Reason', label(k.reason)], ['What is restricted', k.restricted], ['What we need', k.needs], ['First reply', k.first_reply_at ? `Replied ${at(k.first_reply_at)}` : `By ${at(k.first_reply_due)}`], ['Decision', k.decision ?? `By ${day(k.decision_due)}`],
        ...(k.return_cents ? [['Balance return', `${usd(k.return_cents)}: ${k.return_status === 'paid' ? 'sent' : 'being sent'}`] as [string, string]] : [])]} />
      {k.messages.map((m, i) => <Bubble key={i} out={m.author !== 'user'} body={m.body} meta={`${m.author === 'user' ? 'You' : m.author === 'agent' ? `${m.name ?? 'PiggyBank'} (PiggyBank Support)` : 'PiggyBank'} · ${at(m.at)}`} />)}
      {k.status !== 'closed' ? <><Field label="Your reply" value={reply} onChangeText={setReply} multiline maxLength={4000} style={{ minHeight: 70, textAlignVertical: 'top' }} /><Button title="Reply" busy={busy} onPress={() => run(() => acct.act('case_reply', { id: k.id, body: reply }))} />{note}</> : null}
    </Card>
  );
}
function DisputeCard({ x, limits, reload }: { x: Disp; limits: Limits; reload: () => Promise<void> }) {
  const [files, setFiles] = useState<Ev[]>([]);
  const up = useRun(reload);
  const wd = useRun(reload);
  useEffect(() => { if (x.files > 0) acct.evidence(x.id).then((r) => { if (r.ok) setFiles(r.data); }); }, [x.id, x.files]);
  const canAdd = ['submitted', 'sent', 'merchant_response'].includes(x.status);
  return (
    <Card>
      <H2>{`${usd(x.amount_cents)} at ${x.merchant} · ${label(x.status)}`}</H2>
      <Hint>{`${label(x.reason)} · opened ${day(x.created_at)}`}</Hint>
      {x.events.map((e, i) => <P key={i}>{`${at(e.at)}: ${e.note}`}</P>)}
      {files.map((f) => <Button key={f.id} kind="quiet" title={`${f.label} · ${Math.max(1, Math.round(f.bytes / 1024))} KB · ${day(f.at)}`} onPress={async () => { const r = await acct.evidenceFile(f.id); const bad = r.ok ? await shareFile(r.data) : r.error; if (bad) up.setMsg({ kind: 'bad', text: bad }); }} />)}
      {canAdd ? <Acts><FilePicks to="evidence" id={x.id} title="Receipts, chats or tracking pages" ask="What is it? (optional)" askMax={80} max={limits.files} already={x.files} mb={limits.mb}
        hint={x.files >= limits.files ? `This dispute has its ${limits.files} files.` : `Photos or a PDF, up to ${limits.mb} MB each, ${limits.files} in all. They are sent as soon as you choose them.`} done="Added to the dispute." reload={reload} /></Acts> : null}
      {up.note}
      {x.status === 'submitted' ? <><Button title="Withdraw the dispute" kind="quiet" busy={wd.busy} confirm={{ title: 'Withdraw the dispute?', body: 'The payment then stands.', yes: 'Withdraw' }} onPress={() => wd.run(() => acct.act('dispute_withdraw', { id: x.id }))} />{wd.note}</> : null}
    </Card>
  );
}
