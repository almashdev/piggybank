import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import { Image, PanResponder, ScrollView, Text, View } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { stop } from '@almash/kit/time';
import { holdPage, noSwipeBack } from '@almash/kit/native-app/hold-page';
import { KIND_WORD, MAX_FIELDS, nextId, onPage, problems, signDay, signerOf, signWhen, SIZE, STATE_WORD, withoutSigner, type DocView, type Field as Place, type Kind, type SignerIn } from '@almash/kit/src/sign-docs/model.ts';
import { Badge, Button, Card, Field, H1, Note, P, Pressy, Row, Said, success } from '../../ui/ui';
import { PickField } from '../../ui/pickers';
import { HIT, space, type, useTheme } from '../../ui/theme';
import { staffHttp } from '../../session';
import { useNav } from '../../nav';
import { Once } from '../admin/kit';
import { FileLink } from './files';
import { Fold, Page, Section } from './kit';
import { Signers, TZ, type Words } from './StaffDocuments';

// One PDF to sign (the site's /staff/documents/<id>): while it is a draft, the places on its pages, who signs and Send; then who signed,
// reminders, links and the signed PDF. The pages are pictures the server draws (src/server/mobile-sign-docs.ts).
interface Open { doc: DocView; words: Words; shapes: number[]; found: Place[] | null }
const KINDS = Object.keys(KIND_WORD) as Kind[];
// the colours of the signers on the white paper, as on the website
const INK = ['#B3126A', '#1D4ED8', '#0F766E', '#B45309', '#6D28D9'];
const act = <T,>(id: string, p: Record<string, unknown>) => staffHttp.post<T>('/staff/documents/act', { id, p });
const openIt = (id: string, find = false) => staffHttp.post<Open>('/staff/documents/open', { id, find });
const lostWords = (lost: string[] | undefined) => (lost?.length ? `The email to ${lost.join(' and ')} did not go out. Send it again below, or copy the link.` : '');

// ---------------------------------------------------------------- a page with its places
/** One page of the PDF as a picture. `children` gets the size it is drawn at. */
function Sheet1({ id, n, ratio, big, children }: { id: string; n: number; ratio: number; big: boolean; children?: (w: number, h: number) => ReactNode }) {
  const { c } = useTheme();
  const [room, setRoom] = useState(0), [pic, setPic] = useState<string | null>(null), [bad, setBad] = useState(''), [turn, setTurn] = useState(0);
  useEffect(() => {
    let live = true;
    void staffHttp.post<{ type: string; base64: string }>('/staff/documents/page', { id, page: n }).then((r) => { if (!live) return; if (r.ok) { setPic(`data:${r.data.type};base64,${r.data.base64}`); setBad(''); } else setBad(r.error); });
    return () => { live = false; };
  }, [id, n, turn]);
  const w = room * (big ? 2 : 1), h = w * ratio;
  return <View onLayout={(e) => setRoom(e.nativeEvent.layout.width)} style={{ gap: space.s }}>
    {room > 0 ? <ScrollView horizontal keyboardShouldPersistTaps="handled" scrollEnabled={big} showsHorizontalScrollIndicator={big}>
      <View style={{ width: w, height: h, backgroundColor: '#FFFFFF', borderRadius: 4, overflow: 'hidden' }}>
        {pic ? <Image source={{ uri: pic }} accessibilityLabel={`Page ${n}`} resizeMode="stretch" style={{ width: w, height: h }} /> : bad ? null : <Text style={{ padding: space.m, color: '#4B4B57', fontSize: type.small }}>{`Opening page ${n}`}</Text>}
        {children?.(w, h)}
      </View></ScrollView> : null}
    {bad ? <><Note kind="bad">{bad}</Note><Button title="Try again" kind="quiet" onPress={() => setTurn((t) => t + 1)} /></> : null}
    <Text style={{ color: c.text2, fontSize: type.small }}>{`Page ${n}`}</Text>
  </View>;
}
const wordsIn = (f: Place, who: string, many: boolean): string => (f.who === 'us' ? (f.kind === 'check' ? (f.value ? 'X' : '') : f.value ?? '') : many ? `${who.split(' ')[0]}: ${f.label && f.kind === 'text' ? f.label : KIND_WORD[f.kind]}` : f.label && f.kind === 'text' ? f.label : KIND_WORD[f.kind]);
const spokenPlace = (f: Place, who: string): string => `${KIND_WORD[f.kind]}${f.label && f.label !== KIND_WORD[f.kind] ? `, ${f.label}` : ''}, ${f.who === 'us' ? 'filled in by us' : `for ${who}`}`;

/** A place on the page. Press it to choose it; then drag it, or its corner to size it. */
function Box({ f, who, many, on, w, h, pick, set }: { f: Place; who: string; many: boolean; on: boolean; w: number; h: number; pick: () => void; set: (p: Partial<Place>) => void }) {
  const box = useRef<ComponentRef<typeof View>>(null), now = useRef({ f, w, h, set, from: f, letGo: () => {} });
  now.current = { ...now.current, f, w, h, set };
  useEffect(() => () => now.current.letGo(), []);
  const [move, size] = useMemo(() => [false, true].map((corner) => PanResponder.create({
    onStartShouldSetPanResponder: () => true, onMoveShouldSetPanResponder: () => true, onPanResponderTerminationRequest: () => false,
    onPanResponderGrant: () => { const n = now.current; n.letGo(); n.letGo = holdPage(box.current); n.from = n.f; },
    onPanResponderMove: (_, g) => { const n = now.current, a = n.from, dx = g.dx / n.w, dy = g.dy / n.h; n.set(corner ? { w: Math.min(a.w + dx, 1 - a.x), h: Math.min(a.h + dy, 1 - a.y) } : { x: a.x + dx, y: a.y + dy }); },
    onPanResponderRelease: () => now.current.letGo(), onPanResponderTerminate: () => now.current.letGo()
  })), []);
  const bw = f.w * w, bh = f.h * h, x = f.x * w, y = f.y * h, ink = f.who === 'us' ? '#4B4B57' : INK[signerOf(f) % INK.length]!;
  // the place itself can be thinner than a finger: what is pressed is larger than what is drawn
  const tw = Math.max(bw, HIT), th = Math.max(bh, 40), tx = x + (bw - tw) / 2, ty = y + (bh - th) / 2, text = wordsIn(f, who, many);
  const drawn = <View pointerEvents="none" style={{ position: 'absolute', left: (tw - bw) / 2, top: (th - bh) / 2, width: bw, height: bh, borderWidth: on ? 2 : 1, borderColor: ink, backgroundColor: `${ink}${on ? '33' : '1F'}`, borderRadius: 2, justifyContent: 'center', overflow: 'hidden' }}>
    {bh >= 9 && bw >= 24 ? <Text numberOfLines={1} allowFontScaling={false} style={{ color: ink, fontSize: Math.min(12, bh * 0.72), lineHeight: Math.min(15, bh * 0.95), paddingHorizontal: 2 }}>{text}</Text> : null}</View>;
  if (!on) return <View style={{ position: 'absolute', left: tx, top: ty, width: tw, height: th }}><Pressy label={spokenPlace(f, who)} onPress={pick} style={{ width: tw, height: th }}>{drawn}</Pressy></View>;
  return <>
    <View ref={box} accessible accessibilityLabel={`${spokenPlace(f, who)}. Chosen. Drag to move it, or use the buttons under the page.`} {...move!.panHandlers} style={{ position: 'absolute', left: tx, top: ty, width: tw, height: th, zIndex: 2 }}>{drawn}</View>
    <View {...size!.panHandlers} accessible accessibilityLabel="Corner: drag it to size the place" style={{ position: 'absolute', left: x + bw - 10, top: y + bh - 10, width: HIT, height: HIT, zIndex: 3 }}><View pointerEvents="none" style={{ width: 20, height: 20, borderRadius: 10, backgroundColor: ink, borderWidth: 2, borderColor: '#FFFFFF' }} /></View>
  </>;
}

// ---------------------------------------------------------------- a draft
const signersOf = (d: DocView): SignerIn[] => d.signers.map((s) => ({ name: s.name, email: s.email, party_kind: s.party_kind, party_id: s.party_id ?? '' }));
const STEP: Array<[string, (f: Place) => Partial<Place>]> = [['Left', (f) => ({ x: f.x - 0.01 })], ['Right', (f) => ({ x: f.x + 0.01 })], ['Up', (f) => ({ y: f.y - 0.005 })], ['Down', (f) => ({ y: f.y + 0.005 })], ['Wider', (f) => ({ w: f.w + 0.02 })], ['Narrower', (f) => ({ w: f.w - 0.02 })]];
function Editor({ d }: { d: Open }) {
  const { doc, words, shapes } = d, { pop, swap } = useNav(), nav = useContext(NavigationContext);
  const [fields, setFields] = useState<Place[]>(doc.fields.length ? doc.fields : d.found ?? []), [details, setDetails] = useState({ title: doc.title, after_note: doc.after_note ?? '', signers: signersOf(doc) });
  const [picked, setPicked] = useState<string | null>(null), [big, setBig] = useState(false), [edits, setEdits] = useState(doc.fields.length || !d.found?.length ? 0 : 1);
  const foundSay = (n: number) => (n ? `Found ${n} ${n === 1 ? 'place' : 'places'}. Check them, then send.` : 'No places found in this PDF. Add them under each page.');
  const [say, setSay] = useState(d.found ? foundSay(d.found.length) : 'Press a place to choose it, then drag it, or its corner to size it.');
  const [save, setSave] = useState<{ state: 'saved' | 'saving' | 'error'; why?: string }>({ state: 'saved' }), [busy, setBusy] = useState<'' | 'send' | 'find' | 'drop'>(''), [bad, setBad] = useState('');
  useEffect(() => noSwipeBack(nav), [nav]);   // an iPhone goes back on a sideways drag anywhere on the page
  const latest = useRef({ fields, details }), version = useRef(doc.updated_at), waiting = useRef(false), sending = useRef(false), queue = useRef<Promise<boolean>>(Promise.resolve(true));
  latest.current = { fields, details };
  // one save at a time, always of what is on the screen now
  const flush = useCallback(() => (queue.current = queue.current.then(async () => {
    waiting.current = false; setSave({ state: 'saving' });
    const r = await act<{ updated_at: string }>(doc.id, { what: 'save', ...latest.current.details, fields: latest.current.fields });
    if (r.ok) version.current = r.data.updated_at;
    setSave(r.ok ? { state: 'saved' } : { state: 'error', why: r.error });
    return r.ok;
  })), [doc.id]);
  useEffect(() => { if (!edits) return; waiting.current = true; const t = setTimeout(() => { if (!sending.current) void flush(); }, 700); return () => clearTimeout(t); }, [edits, flush]);
  useEffect(() => () => { if (waiting.current && !sending.current) void flush(); }, [flush]);   // leaving at once keeps the last change
  const change = (next: (f: Place[]) => Place[]) => { setFields(next); setEdits((n) => n + 1); };
  const set = (id: string, p: Partial<Place>) => change((all) => all.map((f) => (f.id === id ? onPage({ ...f, ...p }) : f)));
  const edit = (p: Partial<typeof details>) => { setDetails((v) => ({ ...v, ...p })); setEdits((n) => n + 1); };
  const many = details.signers.length > 1, nameOf = (n: number) => details.signers[n]?.name.trim() || (many ? `Signer ${n + 1}` : 'the signer');
  const wrong = problems(fields, details.signers);
  const add = (kind: Kind, page: number) => {
    if (fields.length >= MAX_FIELDS) return;
    // a new signature goes to the first signer who has none yet
    const without = details.signers.findIndex((_, i) => !fields.some((f) => f.kind === 'signature' && signerOf(f) === i)), n = kind === 'signature' && without > 0 ? without : 0, [w, h] = SIZE[kind], id = nextId(fields);
    change((all) => [...all, { id, kind, who: 'signer', ...(n ? { n } : {}), page, ...onPage({ x: 0.5 - w / 2, y: 0.45, w, h }), ...(kind === 'text' ? { required: true } : {}) }]);
    setPicked(id);
  };
  const again = async () => {
    setBusy('find'); setBad('');
    const ok = await flush(), r = ok ? await openIt(doc.id, true) : null;
    setBusy('');
    if (!r) return setBad('It did not save, so the places were not searched again.');
    if (!r.ok) return setBad(r.error);
    const got = r.data.found ?? [];
    setSay(foundSay(got.length));
    if (got.length) { change(() => got); setPicked(null); }
  };
  const send = async () => {
    setBusy('send'); setBad(''); sending.current = true;
    const no = (why: string) => { sending.current = false; setBusy(''); setBad(why); setEdits((n) => n + 1); };
    if (!(await flush())) return no('It did not save, so it was not sent.');
    const r = await act<{ lost: string[] }>(doc.id, { what: 'send', updated_at: version.current });
    if (!r.ok) return no(r.error);
    success(); swap('StaffDocumentsItem', { id: doc.id, sent: lostWords(r.data.lost) });   // who signs is at the top of the page
  };
  const drop = async () => { setBusy('drop'); sending.current = true; const r = await act(doc.id, { what: 'withdraw', note: '' }); setBusy(''); if (r.ok) pop(); else { sending.current = false; setBad(r.error); } };
  const at = fields.find((f) => f.id === picked), mine = !!at && (at.kind === 'text' || at.kind === 'check');
  const panel = at ? <Section title={`This place: ${KIND_WORD[at.kind].toLowerCase()}`} hint={at.kind === 'name' || at.kind === 'date' || at.kind === 'initials' ? 'This fills itself in when they sign.' : undefined}>
    <PickField label="What goes here" value={at.kind} options={KINDS.map((k) => [k, KIND_WORD[k]])} onChange={(v) => { const kind = v as Kind, own = kind === 'text' || kind === 'check'; set(at.id, { kind, who: own ? at.who : 'signer', value: undefined, required: kind === 'text' && at.who === 'signer' ? true : undefined }); }} />
    {many || mine ? <PickField label="Who fills it in" value={at.who === 'us' ? 'us' : String(signerOf(at))} options={[...details.signers.map((_, i): [string, string] => [String(i), many ? nameOf(i) : 'The signer']), ...(mine ? [['us', 'PiggyBank, before it is sent'] as [string, string]] : [])]}
      onChange={(v) => { const us = v === 'us'; set(at.id, { who: us ? 'us' : 'signer', n: us ? undefined : Number(v) || undefined, value: undefined, required: !us && at.kind === 'text' ? true : undefined }); }} /> : null}
    {mine ? <Field label="Name of this place" value={at.label ?? ''} maxLength={80} placeholder="Business address" onChangeText={(label) => set(at.id, { label })} /> : null}
    {mine && at.who === 'us' && at.kind === 'text' ? <Field label="What we fill in" value={at.value ?? ''} maxLength={500} onChangeText={(value) => set(at.id, { value })} /> : null}
    {mine && at.who === 'us' && at.kind === 'check' ? <PickField label="Ticked" value={at.value ? 'yes' : 'no'} options={[['yes', 'Yes'], ['no', 'No']]} onChange={(v) => set(at.id, { value: v === 'yes' ? 'yes' : undefined })} /> : null}
    {mine && at.who === 'signer' ? <PickField label="They must fill this in" value={at.required ? 'yes' : 'no'} options={[['yes', 'Yes'], ['no', 'No']]} onChange={(v) => set(at.id, { required: v === 'yes' })} /> : null}
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>{STEP.map(([title, to]) => <Button key={title} title={title} kind="quiet" onPress={() => set(at.id, to(at))} />)}</View>
    <Button title="Remove this place" kind="quiet" onPress={() => { change((all) => all.filter((f) => f.id !== at.id)); setPicked(null); }} />
    <Button title="Done with this place" onPress={() => setPicked(null)} />
  </Section> : null;
  return <>
    <Note kind="ok">{say}</Note>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}><Button title={big ? 'Smaller pages' : 'Larger pages'} kind="quiet" onPress={() => setBig(!big)} /><Button title="Find the places again" kind="quiet" busy={busy === 'find'} confirm={fields.length ? { title: 'Find the places again?', body: 'The places on the pages now are replaced by the ones we find.', yes: 'Find them' } : undefined} onPress={again} /></View>
    {shapes.map((ratio, i) => { const n = i + 1, here = fields.filter((f) => f.page === n); return <View key={n} style={{ gap: space.m }}>
      <Sheet1 id={doc.id} n={n} ratio={ratio} big={big}>{(w, h) => [...here.filter((f) => f.id !== picked), ...here.filter((f) => f.id === picked)].map((f) => <Box key={f.id} f={f} who={nameOf(signerOf(f))} many={many} on={f.id === picked} w={w} h={h} pick={() => setPicked(f.id)} set={(p) => set(f.id, p)} />)}</Sheet1>
      {at?.page === n ? panel : null}
      <PickField label={`Add a place to page ${n}`} value="" placeholder="Choose what to add" options={KINDS.map((k) => [k, KIND_WORD[k]])} onChange={(k) => add(k as Kind, n)} />
      {here.length ? <Fold title={`Places on page ${n}: ${here.length}`}>{() => here.map((f) => <Row key={f.id} title={f.label || KIND_WORD[f.kind]} detail={`${KIND_WORD[f.kind]}, ${f.who === 'us' ? `we fill it in: ${f.value || 'empty'}` : nameOf(signerOf(f))}`} trailing={f.id === picked ? 'Chosen' : undefined} onPress={() => setPicked(f.id)} />)}</Fold> : null}
    </View>; })}
    <Section title="Details">
      <Field label="Title" value={details.title} maxLength={100} onChangeText={(title) => edit({ title })} />
      <Signers value={details.signers} words={words} onChange={(signers) => edit({ signers })} onRemove={(i) => { change((all) => withoutSigner(all, i)); edit({ signers: details.signers.filter((_, k) => k !== i) }); setPicked(null); }} />
      <Field label="What we must do once it is signed (optional)" value={details.after_note} maxLength={200} placeholder="Set up their account" onChangeText={(after_note) => edit({ after_note })} />
      <P quiet>It becomes a To do when everyone has signed. Leave it empty if nobody must act.</P>
    </Section>
    <Section title="Send" hint={`${fields.length} ${fields.length === 1 ? 'place' : 'places'}. ${many ? `Each of the ${details.signers.length} signers gets an email with their own private link. They can sign in any order.` : 'The signer gets an email with a private link.'}`}>
      {wrong.map((w) => <Note key={w} kind="warn">{w}</Note>)}
      <Button title="Send to be signed" busy={busy === 'send'} disabled={wrong.length > 0} onPress={send} />
      {bad ? <Said ok={false}>{bad}</Said> : null}
      <P quiet>{save.state === 'error' ? `Not saved: ${save.why}` : save.state === 'saving' ? 'Saving' : 'Saved'}</P>
    </Section>
    <Button title="Take this draft away" kind="quiet" busy={busy === 'drop'} confirm={{ title: 'Take this draft away?', body: 'The PDF and its places go. Nobody was asked to sign it.', yes: 'Take it away' }} onPress={drop} />
  </>;
}

// ---------------------------------------------------------------- after it is sent
function Standing({ d, lost, setLost, reload }: { d: Open; lost: string; setLost: (s: string) => void; reload: () => void }) {
  const { doc, words, shapes } = d, { push } = useNav(), { c } = useTheme();
  const [busy, setBusy] = useState(''), [say, setSay] = useState<{ ok: boolean; text: string } | null>(null), [link, setLink] = useState(''), [why, setWhy] = useState(''), [big, setBig] = useState(false);
  const waits = ['sent', 'opened', 'part', 'expired'].includes(doc.state), many = doc.signers.length > 1;
  const run = async (key: string, p: Record<string, unknown>, done: string) => {
    setBusy(key); setSay(null); setLink(''); setLost('');
    const r = await act<{ lost?: string[]; url?: string; id?: string }>(doc.id, p);
    setBusy('');
    if (!r.ok) return setSay({ ok: false, text: r.error });
    if (r.data.id) return push('StaffDocumentsItem', { id: r.data.id });
    if (r.data.url) return setLink(r.data.url);
    if (r.data.lost?.length) setLost(lostWords(r.data.lost)); else if (done) setSay({ ok: true, text: done });
    reload();
  };
  const when = (iso: string) => signWhen(iso, TZ);
  const steps = [['Uploaded', `${when(doc.created_at)}${doc.by ? ` by ${doc.by}` : ''}`], ['Sent', doc.sent_at && when(doc.sent_at)], ['Signed by everyone', doc.signed_at && when(doc.signed_at)], ['Withdrawn', doc.withdrawn_at && `${when(doc.withdrawn_at)}${doc.withdrawn_why ? `: ${doc.withdrawn_why}` : ''}`]].filter((x): x is [string, string] => !!x[1]);
  return <>
    {lost ? <Note kind="bad">{lost}</Note> : null}
    {doc.state === 'signed' ? (doc.filed ? <FileLink title="Open the signed PDF" load={() => staffHttp.post('/staff/documents/file', { id: doc.id, signed: true })} /> : <Note kind="ok">The signed PDF is being made. It shows here in a minute.</Note>) : null}
    {doc.signers.map((s) => <Section key={s.id} title={s.name} hint={`${words.party[s.party_kind] ? `${words.party[s.party_kind]}. ` : ''}${s.email}`}>
      <P>{s.signed_at ? `Signed ${stop(when(s.signed_at))}` : !waits ? 'Did not sign.' : s.ended ? 'Their link has ended.' : `${s.opened_at ? `Opened ${when(s.opened_at)}` : 'Not opened yet'}, the link works until ${signDay(s.link_until!, TZ)}.`}</P>
      {waits && !s.signed_at ? <>
        {s.can_remind ? <Button title={s.told_at && !s.ended ? 'Send a reminder' : 'Send the email again'} kind="quiet" busy={busy === `r${s.id}`} onPress={() => run(`r${s.id}`, { what: 'remind', signer: s.id }, `Sent to ${s.name}.`)} /> : <P quiet>{s.told_count >= 10 ? 'They got 10 emails about this. Call them.' : 'They got an email today. You can remind them tomorrow.'}</P>}
        {!s.ended ? <Button title="Get the link" kind="quiet" busy={busy === `l${s.id}`} onPress={() => run(`l${s.id}`, { what: 'link', signer: s.id }, '')} /> : null}</> : null}
    </Section>)}
    {link ? <Once say="Give this link to this person only: it opens their page." text={link} share="Share the link" /> : null}
    {say ? <Said ok={say.ok}>{say.text}</Said> : null}
    {(doc.state === 'withdrawn' || doc.state === 'expired') && !doc.any_signed && !doc.files_gone ? <Button title="Change it and send again" busy={busy === 'reopen'} onPress={() => run('reopen', { what: 'reopen' }, '')} /> : null}
    {!doc.files_gone && (doc.any_signed || doc.state === 'signed') ? <><Button title="Make a new one from it" kind="quiet" busy={busy === 'copy'} onPress={() => run('copy', { what: 'copy' }, '')} /><P quiet>For a longer period or a change. What is signed here stays signed.</P></> : null}
    {waits ? <Fold title="Withdraw it">{() => <View style={{ gap: space.m }}>
      <Field label={doc.any_signed ? 'Why (the people who signed read this)' : 'Why, for our own record (optional)'} value={why} onChangeText={setWhy} maxLength={300} />
      <P quiet>{`The links stop at once and show nothing.${doc.any_signed ? ' The people who signed get an email with your reason.' : ''}`}</P>
      <Button title="Withdraw" kind="quiet" busy={busy === 'withdraw'} confirm={{ title: 'Withdraw it?', body: 'Nobody can sign it any more.', yes: 'Withdraw' }} onPress={() => (doc.any_signed && why.trim().length < 5 ? setSay({ ok: false, text: 'Write why: the people who signed read it.' }) : run('withdraw', { what: 'withdraw', note: why }, 'Withdrawn.'))} /></View>}</Fold> : null}
    <Card>{steps.map(([k, v]) => <View key={k}><Text style={{ color: c.text2, fontSize: type.small }}>{k}</Text><P>{v}</P></View>)}
      {doc.from ? <Row title={`Made from ${doc.from.number}`} onPress={() => push('StaffDocumentsItem', { id: doc.from!.id })} /> : null}{doc.after_note ? <P quiet>{`Once signed: ${doc.after_note}`}</P> : null}</Card>
    {doc.files_gone ? <Note kind="warn">The PDF was deleted with the account of the person who had to sign.</Note> : <>
      <FileLink title="Open the PDF as sent" load={() => staffHttp.post('/staff/documents/file', { id: doc.id })} />
      <View style={{ flexDirection: 'row' }}><Button title={big ? 'Smaller pages' : 'Larger pages'} kind="quiet" onPress={() => setBig(!big)} /></View>
      {shapes.map((ratio, i) => <Sheet1 key={`${doc.filed}${i}`} id={doc.id} n={i + 1} ratio={ratio} big={big}>{(w, h) => (waits ? doc.fields : []).filter((f) => f.page === i + 1 && f.who === 'signer' && !doc.signers[signerOf(f)]?.signed_at).map((f) => { const ink = INK[(many ? signerOf(f) : 0) % INK.length]!; return <View key={f.id} pointerEvents="none" style={{ position: 'absolute', left: f.x * w, top: f.y * h, width: f.w * w, height: f.h * h, borderWidth: 1, borderColor: ink, backgroundColor: `${ink}1F`, borderRadius: 2 }} />; })}</Sheet1>)}</>}
  </>;
}
const TONE = { signed: 'ok', expired: 'bad', withdrawn: 'bad', draft: 'warn' } as const;
export function StaffDocumentsItem({ id, sent = '' }: { id: string; sent?: string }) {
  const [lost, setLost] = useState(sent);
  return <Page<Open> load={() => openIt(id)} topics={['sign_docs']} deps={[id]}>
    {(d, reload) => <>
      <H1>{d.doc.title}</H1>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', gap: space.s }}><Badge kind={(TONE as Partial<Record<string, 'ok' | 'bad' | 'warn'>>)[d.doc.state] ?? 'accent'}>{STATE_WORD[d.doc.state]}</Badge><P quiet>{d.doc.number}</P></View>
      {d.doc.state === 'draft' ? <Editor key={d.doc.id} d={d} /> : <Standing key={d.doc.id} d={d} lost={lost} setLost={setLost} reload={reload} />}
    </>}
  </Page>;
}
