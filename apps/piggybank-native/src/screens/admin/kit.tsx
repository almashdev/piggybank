import { useCallback, useState, type ReactNode } from 'react';
import { useSavedFields } from '@almash/kit/native-app/useSavedFields';
import { Share, View } from 'react-native';
import { PullActionsList } from '../../ui/PullActions';
import { Badge, Button, Card, Empty, Field, H2, Note, P, Reveal, Row, Said, Screen, Sheet, Skeleton, askFirst, success } from '../../ui/ui';
import { DateField, PickField } from '../../ui/pickers';
import { space } from '../../ui/theme';
import type { Answer } from '@almash/kit/native-app/api-core';
import { useBarSearch } from '@almash/kit/native-app/bar';
import { useUnderBar } from '../../bar';
import { FormVoice } from '@almash/kit/native-app/voice-slot';
import type { PullAction } from '@almash/kit/native-app/pull-actions';
import { spoken } from '../../voice';
import { door, type Tier } from '../../session';
import { CopyButton } from '../account/parts';
import { Saved, useLoad } from '../../load';
import { buildParams, initial, saidBy, label as words, type FieldDef, type Values } from '../../admin-form';

// The shared pieces of every Admin screen: a page with pull actions (search, new, filter), tiles, forms that call the
// same door writes as the website's forms, one-tap actions with a confirmation, and a picker. Nothing here has its own style.
export type { Tier };
export const rd = <T,>(name: string, p: Record<string, unknown> = {}, tier: Tier = 'admin') => door.read<T>(tier, name, p);

export interface Block { id: string; node: ReactNode; find?: string; /** shown only by a search that finds it (another group of a long page) */ away?: boolean }
type Filter = { title: string; options: Array<[string, string]>; value: string; onChange: (v: string) => void };
type Newer = { title: string; render: (close: () => void) => ReactNode };

/** A screen of blocks: skeleton while loading, the error (offline too), an empty state, and the pull actions on top. */
export function Page<T>({ load, deps, blocks, empty, create, filter, intro, search = '' }: { /** what an address asks to search for */ search?: string; load: () => Promise<Answer<T>>; deps?: unknown[]; blocks: (d: T, reload: () => Promise<void>) => Block[]; empty?: { title: string; body?: string }; create?: Newer; filter?: Filter; intro?: ReactNode }) {
  const { data, error, busy, reload, at } = useLoad(load, deps);
  const [q, setQ] = useState(search);
  const [find, setFind] = useState(!!search);
  const [sheet, setSheet] = useState<null | 'new' | 'filter'>(null);
  const actions: PullAction[] = [...(create ? [{ id: 'new', label: create.title }] : []), ...(filter ? [{ id: 'filter', label: 'Filter' }] : [])];
  const inBar = useUnderBar();
  useBarSearch(inBar ? { placeholder: 'Search this page', value: q, onChange: setQ } : null);
  if (data === null && busy) return <Screen><Skeleton lines={7} /></Screen>;
  const all = data ? blocks(data, reload) : [];
  const want = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = want.length ? all.filter((b) => (b.find === undefined ? !b.away : want.every((w) => b.find!.toLowerCase().includes(w)))) : all.filter((b) => !b.away);
  // A list with nothing in it says so under its introduction too.
  const rows = !want.length && empty && shown.length && shown.every((b) => ['intro', 'status', 'which'].includes(b.id)) ? [...shown, { id: 'empty', node: <Empty title={empty.title} body={empty.body} /> }] : shown;
  return (
    <>
      <PullActionsList data={rows} keyExtractor={(b: Block) => b.id} onRefresh={reload} actions={actions} onAction={(id) => setSheet(id === 'new' ? 'new' : 'filter')} hasSearch={!inBar} onSearch={() => setFind(true)}
        contentContainerStyle={{ padding: space.l, gap: space.m }}
        header={<View style={{ gap: space.m }}>{intro}{filter ? <P quiet>{`${filter.title}: ${filter.options.find(([v]) => v === filter.value)?.[1] ?? filter.value}`}</P> : null}
          {find && !inBar ? <Field label="Search" value={q} onChangeText={setQ} autoFocus returnKeyType="search" autoCapitalize="none" /> : null}<Saved at={at} error={error} reload={reload} /></View>}
        ListEmptyComponent={data === null ? undefined : <Empty title={empty?.title ?? 'Nothing here yet'} body={empty?.body} />}
        renderItem={({ item, index }: { item: Block; index: number }) => <Reveal i={index}>{item.node}</Reveal>} />
      {create ? <Sheet open={sheet === 'new'} onClose={() => setSheet(null)} title={create.title}>{create.render(() => { setSheet(null); reload(); })}</Sheet> : null}
      {filter ? <Sheet open={sheet === 'filter'} onClose={() => setSheet(null)} title={filter.title}>
        {filter.options.map(([v, l]) => <Row key={v} title={l} trailing={v === filter.value ? 'Chosen' : undefined} onPress={() => { filter.onChange(v); setSheet(null); }} />)}</Sheet> : null}
    </>
  );
}

export { Tiles } from '../../ui/Tiles';
export { Fold } from '../../ui/Fold';

export const Section = ({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) => (
  <Card><H2>{title}</H2>{hint ? <P quiet>{hint}</P> : null}{children}</Card>
);
export const Status = ({ s }: { s: string | null | undefined }) => (s ? <Badge kind={/^(ok|active|sent|connected|approved|signed|done|fixed|hired|paid|published|passed|confirmed)$/.test(s) ? 'ok' : /^(failed|bad|refused|cancelled|declined|broken|expired|suspended|mismatch)$/.test(s) ? 'bad' : /^(off|closed|paused|ended)$/.test(s) ? 'warn' : 'accent'}>{words(s)}</Badge> : null);

/** A link or a key the server shows once: copy it or pass it on, it is not shown again. */
export const Once = ({ say, text, share }: { say: string; text: string; share: string }) => <><Note kind="ok">{say}</Note><P>{text}</P><CopyButton text={text} /><Button title={share} kind="quiet" onPress={() => Share.share({ message: text })} /></>;
/** The answer of a call as a one line note under a form or a button. */
function useRun() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const run = useCallback(async (fn: () => Promise<Answer<unknown>>, done: string, then?: (d: unknown) => void) => {
    setBusy(true); setNote(null);
    const r = await fn();
    setBusy(false);
    if (r.ok) { success(); setNote({ ok: true, text: saidBy(r.data, done) }); then?.(r.data); } else setNote({ ok: false, text: r.error });
    return r.ok;
  }, []);
  return { busy, note, run, clear: () => setNote(null) };
}
const ask = (text: string, yes: string): Promise<boolean> => askFirst({ title: yes, body: text, yes });

/** One tap that makes a door write (or a custom call), after a confirmation when it changes something that is hard to undo. */
export function Act({ title, tier = 'admin', name, p = {}, done = 'Saved.', confirm, kind = 'quiet', call, onDone }: { title: string; tier?: Tier; name?: string; p?: Record<string, unknown>; done?: string; confirm?: string; kind?: 'primary' | 'accent' | 'quiet'; call?: () => Promise<Answer<unknown>>; onDone?: (d: unknown) => void }) {
  const { busy, note, run } = useRun();
  return (
    <View style={{ gap: space.xs }}>
      <Button title={title} kind={kind} busy={busy} onPress={async () => { if (confirm && !(await ask(confirm, title))) return; await run(call ?? (() => door.do(tier, name!, p)), done, onDone); }} />
      {note ? <Said ok={note.ok}>{note.text}</Said> : null}
    </View>
  );
}

export function Input({ f, value, onChange }: { f: FieldDef; value: string; onChange: (v: string) => void }) {
  if (f.kind === 'select' || f.kind === 'check') return <PickField label={f.label} value={value} options={f.kind === 'check' ? [['true', 'On'], ['false', 'Off']] : f.options ?? []} onChange={onChange} />;
  if (f.kind === 'date' || f.kind === 'datetime') return <View style={{ gap: space.xs }}><DateField label={f.required ? `${f.label} (needed)` : f.label} value={value} onChange={onChange} time={f.kind === 'datetime'} />{f.hint ? <P quiet>{f.hint}</P> : null}</View>;
  const k = f.kind;
  return (
    <View>
      <Field label={f.required ? `${f.label} (needed)` : f.label} value={value} onChangeText={onChange} maxLength={f.as === 'n' ? undefined : f.max} multiline={k === 'long'} style={k === 'long' ? { minHeight: 110, textAlignVertical: 'top' } : undefined}
        keyboardType={k === 'digits' ? 'decimal-pad' : k === 'email' ? 'email-address' : k === 'url' ? 'url' : 'default'} autoCapitalize={k === 'email' || k === 'url' ? 'none' : 'sentences'} />
      {f.hint ? <P quiet>{f.hint}</P> : null}
    </View>
  );
}

/** A form that makes one door write, with the website's field names. It lists what is missing, keeps what was typed when the
 *  database refuses, and says the database's reason in plain words. */
export function Form({ fields, tier = 'admin', name, set, submit, done = 'Saved.', confirm, call, reset = true, onDone, children }: { fields: FieldDef[]; tier?: Tier; name?: string; set?: Record<string, unknown>; submit: string; done?: string; confirm?: string; call?: (p: Record<string, unknown>) => Promise<Answer<unknown>>; reset?: boolean; onDone?: (d: unknown) => void; children?: ReactNode }) {
  const [v, setV] = useState<Values>(() => initial(fields));
  useSavedFields(initial(fields), setV);
  const { busy, note, run } = useRun();
  const go = async () => {
    const b = buildParams(fields, v, set);
    if (!b.ok) return run(async () => ({ ok: false as const, error: b.error, code: 'bad_request' as const }), '');
    if (confirm && !(await ask(confirm, submit))) return;
    const ok = await run(() => (call ? call(b.p) : door.do(tier, name!, b.p)), done, onDone);
    if (ok && reset) setV(initial(fields));
  };
  return (
    <View style={{ gap: space.m }}>
      <FormVoice fields={spoken(fields, (f) => f.key)} values={v} onFill={(got) => setV((o) => ({ ...o, ...got }))} />
      {fields.map((f) => <Input key={f.key} f={f} value={v[f.key] ?? ''} onChange={(x) => setV((o) => ({ ...o, [f.key]: x }))} />)}
      {children}
      <Button title={submit} busy={busy} onPress={go} />
      {note ? <Said ok={note.ok}>{note.text}</Said> : null}
    </View>
  );
}

