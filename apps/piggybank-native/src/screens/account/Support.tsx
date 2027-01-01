import { stop } from '@almash/kit/time';
import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { Button, Field, Note, P, Picture } from '../../ui/ui';
import { PickField } from '../../ui/pickers';
import { space } from '../../ui/theme';
import { acct, evidenceLimits } from '../../account-api';
import { useNav } from '../../nav';
import { FilePicks } from './FilePicks';
import { shareFile } from '../../share';
import { all, at, type Case, type Limits, type Thread } from '../../account';
import { Bubble, Hint, Page, Safety, Section, useRun } from './parts';
import { Acts, useReadOnly } from '../../ui/readonly';

// One conversation with the team: messages, case messages and photos in one list, newest at the end, and when a reply comes. The team
// answers here and by email. Support never messages first.
export function Support() {
  return <Page title="Support" load={async () => { const [r, l] = await Promise.all([all(acct.thread(), acct.cases()), evidenceLimits()]); return r.ok ? { ok: true as const, data: { t: r.data[0], cases: r.data[1], l } } : r; }}>{({ t, cases, l }, reload) => <Body t={t} limits={l} open={cases.filter((k) => k.status !== 'closed')} reload={reload} />}</Page>;
}
/** A photo of the conversation. It comes from the server with the person's own sign-in, never from a public address. */
function Photo({ id, type }: { id: string; type: string }) {
  const [src, setSrc] = useState<string | null>(null);
  const [err, setErr] = useState('');
  const pdf = type === 'application/pdf';
  useEffect(() => { if (pdf) return; let on = true; void acct.supportFile(id).then((r) => { if (!on) return; if (r.ok) setSrc(`data:${r.data.type};base64,${r.data.data}`); else setErr(r.error); }); return () => { on = false; }; }, [id, pdf]);
  const open = async () => { const r = await acct.supportFile(id); setErr((r.ok ? await shareFile({ name: pdf ? 'document.pdf' : `photo.${r.data.type.split('/')[1]}`, ...r.data }) : r.error) ?? ''); };
  return <View style={{ gap: space.s, minWidth: 180 }}>{src ? <Picture uri={src} alt="The photo you sent" height={180} /> : null}<Button title={pdf ? 'Open the PDF' : 'Open the photo'} kind="quiet" onPress={open} />{err ? <Note kind="bad">{err}</Note> : null}</View>;
}
function Body({ t, open, limits, reload }: { t: Thread; open: Case[]; limits: Limits; reload: () => Promise<void> }) {
  const ro = useReadOnly();
  const nav = useNav();
  const [body, setBody] = useState('');
  const [about, setAbout] = useState(open.find((k) => k.status === 'waiting_on_you')?.id ?? '');
  const { busy, run, note, setMsg } = useRun(async () => { setBody(''); await reload(); });
  const send = () => {
    if (body.trim().length < 3) return setMsg({ kind: 'bad', text: 'Write your question first.' });
    return run(() => acct.act('support_send', { body: body.trim(), ...(about ? { case: about } : {}) }));
  };
  return (
    <>
      <P quiet>{t.reply_by ? `Your first reply comes by ${stop(at(t.reply_by))}` : `A person replies within ${t.hours} hours, here and by email.`}</P>
      <Section title="Messages">{t.messages.length ? t.messages.map((m, i) => (
        <Bubble key={`${m.at}${i}`} out={m.who !== 'you'} body={m.body} meta={`${m.who === 'you' ? 'You' : m.who === 'us' ? `${m.by ?? 'PiggyBank'}, PiggyBank Support` : 'PiggyBank'} · ${at(m.at)}${m.case ? ` · ${m.case}` : ''}`}>{m.photos.map((f) => <Photo key={f.id} id={f.id} type={f.type} />)}</Bubble>)) : <Hint>No messages yet.</Hint>}</Section>
      {!ro && open.length ? <PickField label="About" value={about} options={[['', 'A question'], ...open.map((k) => [k.id, `Case ${k.number}`] as [string, string])]} onChange={setAbout} /> : null}
      <Field label="Your message" value={body} onChangeText={setBody} multiline numberOfLines={5} maxLength={4000} returnKeyType="send" enterKeyHint="send" style={{ minHeight: 120, textAlignVertical: 'top' }} />
      <Button title="Send to support" busy={busy} onPress={send} />
      {note}
      <Acts><Section title="Send photos"><FilePicks to="support" id="photos" title="Photos or PDFs" ask="What do they show? (optional)" askMax={500} max={10} mb={limits.mb}
        hint={`JPEG, PNG or PDF, up to ${limits.mb} MB each, 10 at once. They are sent as soon as you choose them. Leave out card numbers, codes and PINs.`} done="Sent. Our team replies here." reload={reload} /></Section></Acts>
      <Button title="Cases and disputes" kind="quiet" onPress={() => nav.push('AccountCases')} />
      <Safety />
    </>
  );
}
