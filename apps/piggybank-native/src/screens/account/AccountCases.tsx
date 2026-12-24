import { useEffect, useState } from 'react';
import * as DocumentPicker from 'expo-document-picker';
import * as FileSystem from 'expo-file-system/legacy';
import * as ImagePicker from 'expo-image-picker';
import { Button, Card, Empty, Field, H2, P } from '../../ui/ui';
import { acct } from '../../account-api';
import { shareFile } from '../../share';
import { at, day, evidenceCheck, label, usd, type Case, type Disp, type Ev } from '../../account';
import { Bubble, Hint, Kv, Page, Section, useRun } from './parts';

// Help and cases: what is restricted and why, the time to a reply and a decision, case messages, disputes with their
// timeline and evidence files (photo from the camera or the library, or a PDF), and opening a new case.
export function AccountCases() {
  return <Page title="Help and cases" load={async () => { const [c, d] = await Promise.all([acct.cases(), acct.disputes()]); return c.ok ? (d.ok ? { ok: true as const, data: { c: c.data, d: d.data } } : d) : c; }}>{({ c, d }, reload) => <Body cases={c} disputes={d} reload={reload} />}</Page>;
}
function Body({ cases, disputes, reload }: { cases: Case[]; disputes: Disp[]; reload: () => Promise<void> }) {
  const [body, setBody] = useState('');
  const { busy, run, note } = useRun(async () => { setBody(''); await reload(); });
  return (
    <>
      <Hint>If we or the card issuer ever restrict your account, you see it here at once: what is restricted, why, what we need, and when you hear back. A person replies within 24 hours and decides within 5 business days, or writes to you with the reason it takes longer. Your remaining balance goes back to you unless a legal order stops it.</Hint>
      <Section title="Ask for help">
        <Field label="What do you need?" value={body} onChangeText={setBody} multiline maxLength={4000} style={{ minHeight: 90, textAlignVertical: 'top' }} />
        <Button title="Open a case" busy={busy} onPress={() => run(() => acct.act('support_open', { body }))} />
        {note}
        <Hint>Or message the bot with /support. Support never messages you first.</Hint>
      </Section>
      <Section title="Your cases">
        {cases.length ? cases.map((k) => <CaseCard key={k.id} k={k} reload={reload} />) : <Empty title="No cases" body="That is good news." />}
      </Section>
      <Section title="Disputes">
        <Hint>Disputes are free. The money comes back only if a dispute is won; there is no credit while it is open.</Hint>
        {disputes.length ? disputes.map((x) => <DisputeCard key={x.id} x={x} reload={reload} />) : <Hint>No disputes. Start one from a payment in Payments.</Hint>}
      </Section>
    </>
  );
}
function CaseCard({ k, reload }: { k: Case; reload: () => Promise<void> }) {
  const [reply, setReply] = useState('');
  const { busy, run, note } = useRun(async () => { setReply(''); await reload(); });
  return (
    <Card>
      <H2>{`${k.number} · ${label(k.type)} · ${label(k.status)}`}</H2>
      <Kv rows={[['Reason', label(k.reason)], ['What is restricted', k.restricted], ['What we need', k.needs], ['First reply', k.first_reply_at ? `Replied ${at(k.first_reply_at)}` : `By ${at(k.first_reply_due)}`], ['Decision', k.decision ?? `By ${day(k.decision_due)}`],
        ...(k.return_cents ? [['Balance return', `${usd(k.return_cents)}: ${k.return_status === 'paid' ? 'sent' : 'being sent'}`] as [string, string]] : [])]} />
      {k.messages.map((m, i) => <Bubble key={i} out={m.author !== 'user'} body={m.body} meta={`${m.author === 'user' ? 'You' : m.author === 'agent' ? `${m.name ?? 'PiggyBank'} (PiggyBank Support)` : 'PiggyBank'} · ${at(m.at)}`} />)}
      {k.status !== 'closed' ? <><Field label="Your reply" value={reply} onChangeText={setReply} multiline maxLength={4000} style={{ minHeight: 70, textAlignVertical: 'top' }} /><Button title="Reply" busy={busy} onPress={() => run(() => acct.act('case_reply', { id: k.id, body: reply }))} />{note}</> : null}
    </Card>
  );
}
function DisputeCard({ x, reload }: { x: Disp; reload: () => Promise<void> }) {
  const [files, setFiles] = useState<Ev[]>([]);
  const [label_, setLabel] = useState('');
  const up = useRun(reload);
  const wd = useRun(reload);
  useEffect(() => { if (x.files > 0) acct.evidence(x.id).then((r) => { if (r.ok) setFiles(r.data); }); }, [x.id, x.files]);
  const canAdd = ['submitted', 'sent', 'merchant_response'].includes(x.status);
  // JPEG from the camera or the library; the server reads the type from the bytes
  const add = async (camera: boolean) => {
    // the phone's own photo picker gives only the picture that is chosen, so it needs no permission; the camera does
    if (camera && !(await ImagePicker.requestCameraPermissionsAsync()).granted) { up.setMsg({ kind: 'bad', text: 'Allow the camera in your phone settings to take a photo.' }); return; }
    const r = await (camera ? ImagePicker.launchCameraAsync : ImagePicker.launchImageLibraryAsync)({ mediaTypes: ['images'], base64: true, quality: 0.7 });
    const a = r.canceled ? null : r.assets[0];
    if (!a?.base64) return;
    await up.run(() => acct.evidenceAdd({ id: x.id, label: label_, name: a.fileName ?? 'photo.jpg', data: a.base64 as string }));
    setLabel('');
  };
  // PDF (or JPEG/PNG) from Files, with the site's type and size limits
  const addFile = async () => {
    const r = await DocumentPicker.getDocumentAsync({ type: ['application/pdf', 'image/jpeg', 'image/png'], copyToCacheDirectory: true });
    const a = r.canceled ? null : r.assets[0];
    if (!a) return;
    const bad = evidenceCheck(a);
    if (bad) { up.setMsg({ kind: 'bad', text: bad }); return; }
    const b64 = await FileSystem.readAsStringAsync(a.uri, { encoding: FileSystem.EncodingType.Base64 }).catch(() => '');
    if (!b64) { up.setMsg({ kind: 'bad', text: 'Could not read that file.' }); return; }
    await up.run(() => acct.evidenceAdd({ id: x.id, label: label_, name: a.name, data: b64 }));
    setLabel('');
  };
  return (
    <Card>
      <H2>{`${usd(x.amount_cents)} at ${x.merchant} · ${label(x.status)}`}</H2>
      <Hint>{`${label(x.reason)} · opened ${day(x.created_at)}`}</Hint>
      {x.events.map((e, i) => <P key={i}>{`${at(e.at)}: ${e.note}`}</P>)}
      {files.map((f) => <Button key={f.id} kind="quiet" title={`${f.label} · ${Math.max(1, Math.round(f.bytes / 1024))} KB · ${day(f.at)}`} onPress={async () => { const r = await acct.evidenceFile(f.id); const bad = r.ok ? await shareFile(r.data) : r.error; if (bad) up.setMsg({ kind: 'bad', text: bad }); }} />)}
      {canAdd ? <>
        <Field label="What is it? (optional)" value={label_} onChangeText={setLabel} maxLength={80} placeholder="Receipt, chat with the shop, tracking page" />
        <Button title="Take a photo" kind="quiet" busy={up.busy} onPress={() => add(true)} />
        <Button title="Choose a photo" kind="quiet" busy={up.busy} onPress={() => add(false)} />
        <Button title="Choose a PDF" kind="quiet" busy={up.busy} onPress={addFile} />
        <Hint>JPEG, PNG or PDF, up to 10 MB.</Hint>
        </> : null}
      {up.note}
      {x.status === 'submitted' ? <><Button title="Withdraw the dispute" kind="quiet" busy={wd.busy} confirm={{ title: 'Withdraw the dispute?', body: 'The payment then stands.', yes: 'Withdraw' }} onPress={() => wd.run(() => acct.act('dispute_withdraw', { id: x.id }))} />{wd.note}</> : null}
    </Card>
  );
}
