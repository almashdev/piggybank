import { useEffect, useState } from 'react';
import { View } from 'react-native';
import { MAX_MB, MAX_SIGNERS, STATE_WORD, stateLine, type DocRow, type SignerIn } from '@almash/kit/src/sign-docs/model.ts';
import { Button, Field, H2, Note, P, Row, Sheet } from '../../ui/ui';
import { space } from '../../ui/theme';
import { pickFile, type Picked } from '../../attach';
import { staffHttp } from '../../session';
import { useNav } from '../../nav';
import { b64 } from '../admin/files';
import { StaffList } from './kit';

// PDFs to sign (the site's /staff/documents): upload a PDF, name who signs, and follow each document. The places on its pages are in
// StaffDocumentsItem. The server finds them, draws the pages and sends the emails (src/server/mobile-sign-docs.ts).
export const TZ = 'America/Toronto';
export type Words = { party: Record<string, string>; find: string };
interface List { rows: DocRow[]; words: Words; sees: string }
interface Person { kind: string; id: string; name: string; email: string | null; business: string | null }
const NOBODY: SignerIn = { name: '', email: '', party_kind: 'other', party_id: '' };
const TONE: Partial<Record<DocRow['state'], 'ok' | 'bad' | 'warn'>> = { signed: 'ok', expired: 'bad', withdrawn: 'bad', draft: 'warn' };

/** One person who signs: found on file, or a name and an email typed in. */
function Signer({ n, of, value, words, onChange, remove }: { n: number; of: number; value: SignerIn; words: Words; onChange: (s: SignerIn) => void; remove?: () => void }) {
  const [q, setQ] = useState(''), [found, setFound] = useState<{ q: string; people: Person[] } | null>(null), typed = q.trim();
  useEffect(() => {
    if (typed.length < 2) return;
    let live = true;
    const t = setTimeout(async () => { const r = await staffHttp.post<{ people: Person[] }>('/staff/documents/people', { q: typed }); if (live && r.ok) setFound({ q: typed, people: r.data.people }); }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [typed]);
  const list = typed.length >= 2 && found?.q === typed ? found.people : null, who = of > 1 ? `Signer ${n + 1}: ` : '';
  return (
    <View style={{ gap: space.m }}>
      <H2>{of > 1 ? `Signer ${n + 1}` : 'Who signs'}</H2>
      {value.party_kind !== 'other' ? <Row title={`${words.party[value.party_kind] ?? 'Person'} on file`} detail="Press to choose someone else." onPress={() => onChange({ ...value, party_kind: 'other', party_id: '' })} /> : <>
        <Field label={`${who}Find ${words.find}`} value={q} onChangeText={setQ} placeholder="Name, business or email" autoCapitalize="none" returnKeyType="search" maxLength={60} />
        {list?.map((p) => <Row key={`${p.kind}${p.id}`} title={`${p.name}${p.business && p.business !== p.name ? `, ${p.business}` : ''}`} detail={words.party[p.kind]} onPress={() => { onChange({ party_kind: p.kind, party_id: p.id, name: p.name, email: p.email ?? '' }); setQ(''); }} />)}
        {list && !list.length ? <P quiet>Nobody found. Type their name and email below.</P> : null}</>}
      <Field label={`${who}Full name`} value={value.name} onChangeText={(name) => onChange({ ...value, name })} maxLength={120} autoCapitalize="words" />
      <Field label={`${who}Email`} value={value.email} onChangeText={(email) => onChange({ ...value, email })} maxLength={200} keyboardType="email-address" autoCapitalize="none" />
      {remove ? <Button title={`Take ${value.name.trim() || `signer ${n + 1}`} off`} kind="quiet" onPress={remove} /> : null}
    </View>
  );
}
export function Signers({ value, words, onChange, onRemove }: { value: SignerIn[]; words: Words; onChange: (s: SignerIn[]) => void; onRemove: (i: number) => void }) {
  return <View style={{ gap: space.l }}>
    {value.map((s, i) => <Signer key={i} n={i} of={value.length} value={s} words={words} onChange={(v) => onChange(value.map((x, k) => (k === i ? v : x)))} remove={value.length > 1 ? () => onRemove(i) : undefined} />)}
    {value.length < MAX_SIGNERS ? <Button title="Add another signer" kind="quiet" onPress={() => onChange([...value, NOBODY])} /> : null}
  </View>;
}
/** A new document: the PDF, its title and who signs. */
function New({ words, onMade }: { words: Words; onMade: (id: string) => void }) {
  const [who, setWho] = useState<SignerIn[]>([NOBODY]), [title, setTitle] = useState(''), [file, setFile] = useState<Picked | null>(null), [busy, setBusy] = useState(false), [bad, setBad] = useState('');
  const pick = async () => {
    setBad('');
    const f = await pickFile(MAX_MB).catch(() => ({ error: 'The file could not be opened. Try again.' }));
    if (!f) return;
    if ('error' in f) return setBad(f.error);
    if (f.type !== 'application/pdf') return setBad('Choose a PDF.');
    setFile(f);
    if (!title) setTitle(f.name.replace(/\.pdf$/i, '').replace(/[._-]+/g, ' ').trim().slice(0, 100));
  };
  const send = async () => {
    const need = [...(file ? [] : ['the PDF']), ...(title.trim().length < 2 ? ['the title'] : []), ...(who.some((s) => s.name.trim().length < 2 || !s.email.includes('@')) ? ['the name and email of everyone who signs'] : [])];
    if (need.length || !file) return setBad(`Still needed: ${need.join(', ')}.`);
    setBusy(true); setBad('');
    const data = await b64(file.uri).catch(() => '');
    const r = data ? await staffHttp.post<{ id: string }>('/staff/documents/new', { title: title.trim(), signers: JSON.stringify(who), b64: data }) : { ok: false as const, error: 'The file could not be read. Choose it again.' };
    setBusy(false);
    if (r.ok) onMade(r.data.id); else setBad(r.error);
  };
  return <View style={{ gap: space.m }}>
    <Button title={file ? 'Choose another PDF' : `Choose a PDF, up to ${MAX_MB} MB`} kind="quiet" onPress={pick} />
    {file ? <Note kind="ok">{`Ready to send: ${file.name || 'a PDF'}`}</Note> : null}
    <Field label="Title, as the signer sees it" value={title} onChangeText={setTitle} maxLength={100} />
    <Signers value={who} words={words} onChange={setWho} onRemove={(i) => setWho(who.filter((_, k) => k !== i))} />
    <Button title="Upload and find the places" busy={busy} onPress={send} />
    {bad ? <Note kind="bad">{bad}</Note> : null}
  </View>;
}
export function StaffDocuments() {
  const { push } = useNav(), [open, setOpen] = useState(false), [words, setWords] = useState<Words | null>(null), [sees, setSees] = useState('');
  const load = async () => { const r = await staffHttp.post<List>('/staff/documents'); if (r.ok) { setWords(r.data.words); setSees(r.data.sees); } return r; };
  return <>
    <StaffList<List> title="PDFs to sign" purpose={`Upload a PDF, check the places to fill in, and send it to the people who sign. Everyone gets the signed PDF with its certificate. ${sees}`.trim()} topics={['sign_docs']} load={load} empty="No PDFs to sign yet. Upload the first one."
      extra={<Button title="New PDF" disabled={!words} onPress={() => setOpen(true)} />} actions={words ? [{ id: 'new', label: 'New' }] : []} onAction={() => setOpen(true)}
      rows={(d) => d.rows.map((r) => ({ id: r.id, title: r.title, detail: `${r.number}. ${r.signers.map((s) => s.name).join(', ')}. ${stateLine(r, TZ)}`, state: STATE_WORD[r.state], tone: TONE[r.state], onPress: () => push('StaffDocumentsItem', { id: r.id }) }))} />
    {words ? <Sheet open={open} onClose={() => setOpen(false)} title="New PDF to sign"><New words={words} onMade={(id) => { setOpen(false); push('StaffDocumentsItem', { id }); }} /></Sheet> : null}
  </>;
}
