import { useCallback, useState, type ReactNode } from 'react';
import { Alert, KeyboardAvoidingView, Platform, ScrollView, Share, Text, View } from 'react-native';
import { PullActionsList } from '@almash/kit/native-app/PullActions';
import { Badge, Button, Card, Empty, Field, H2, Note, P, Pressy, Reveal, Row, Screen, Sheet, Skeleton, success } from '@almash/kit/native-app/ui';
import { space, type, useTheme } from '@almash/kit/native-app/theme';
import type { Answer } from '@almash/kit/native-app/api-core';
import type { PullAction } from '@almash/kit/native-app/pull-actions';
import { door, type Tier } from '../../session';
import { useLoad } from '../../load';
import { buildParams, initial, label as words, type FieldDef, type Values } from '../../admin-form';

// The shared pieces of every Admin screen: a page with pull actions (search, new, filter), tiles, forms that call the
// same door writes as the website's forms, one-tap actions with a confirmation, and a picker. Nothing here has its own style.
export type { Tier };
export const rd = <T,>(name: string, p: Record<string, unknown> = {}, tier: Tier = 'admin') => door.read<T>(tier, name, p);

export interface Block { id: string; node: ReactNode; find?: string }
type Filter = { title: string; options: Array<[string, string]>; value: string; onChange: (v: string) => void };
type Newer = { title: string; render: (close: () => void) => ReactNode };

/** A screen of blocks: skeleton while loading, the error (offline too), an empty state, and the pull actions on top. */
export function Page<T>({ load, deps, blocks, empty, create, filter, intro }: { load: () => Promise<Answer<T>>; deps?: unknown[]; blocks: (d: T, reload: () => Promise<void>) => Block[]; empty?: { title: string; body?: string }; create?: Newer; filter?: Filter; intro?: ReactNode }) {
  const { data, error, busy, reload } = useLoad(load, deps);
  const [q, setQ] = useState('');
  const [find, setFind] = useState(false);
  const [sheet, setSheet] = useState<null | 'new' | 'filter'>(null);
  const actions: PullAction[] = [...(create ? [{ id: 'new', label: 'New' }] : []), ...(filter ? [{ id: 'filter', label: 'Filter' }] : [])];
  if (data === null && busy) return <Screen><Skeleton lines={7} /></Screen>;
  const all = data ? blocks(data, reload) : [];
  const shown = q ? all.filter((b) => b.find === undefined || b.find.toLowerCase().includes(q.toLowerCase())) : all;
  return (
    <>
      <PullActionsList data={shown} keyExtractor={(b: Block) => b.id} onRefresh={reload} actions={actions} onAction={(id) => setSheet(id === 'new' ? 'new' : 'filter')} hasSearch onSearch={() => setFind(true)}
        contentContainerStyle={{ padding: space.l, gap: space.m }}
        header={<View style={{ gap: space.m }}>{intro}{create ? <Button title={create.title} kind="quiet" onPress={() => setSheet('new')} /> : null}{filter ? <Button title={`${filter.title}: ${filter.options.find(([v]) => v === filter.value)?.[1] ?? filter.value}`} kind="quiet" onPress={() => setSheet('filter')} /> : null}
          {find ? <Field label="Search" value={q} onChangeText={setQ} autoFocus returnKeyType="search" autoCapitalize="none" /> : null}{error ? <Note kind="bad">{error}</Note> : null}</View>}
        ListEmptyComponent={error && data === null ? <Button title="Try again" onPress={reload} /> : <Empty title={empty?.title ?? 'Nothing here yet'} body={empty?.body} />}
        renderItem={({ item, index }: { item: Block; index: number }) => <Reveal i={index}>{item.node}</Reveal>} />
      {create ? <Tall open={sheet === 'new'} onClose={() => setSheet(null)} title={create.title}>{create.render(() => { setSheet(null); reload(); })}</Tall> : null}
      {filter ? <Sheet open={sheet === 'filter'} onClose={() => setSheet(null)} title={filter.title}>
        {filter.options.map(([v, l]) => <Row key={v} title={l} trailing={v === filter.value ? 'Chosen' : undefined} onPress={() => { filter.onChange(v); setSheet(null); }} />)}</Sheet> : null}
    </>
  );
}

/** The kit's sheet with room for a long form and the keyboard. */
export function Tall({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <Sheet open={open} onClose={onClose} title={title}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <ScrollView style={{ maxHeight: 420 }} keyboardShouldPersistTaps="handled" contentContainerStyle={{ gap: space.m }}>{children}</ScrollView>
      </KeyboardAvoidingView>
    </Sheet>
  );
}

export function Tiles({ items }: { items: Array<{ k: string; v: string | number; warn?: boolean; onPress?: () => void }> }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
      {items.map((t) => (
        <View key={t.k} style={{ flexBasis: '48%', flexGrow: 1 }}>
          <Card onPress={t.onPress}>
            <Text style={{ fontSize: type.h2, fontWeight: '700', color: t.warn ? c.warn : c.text }}>{String(t.v)}</Text>
            <Text style={{ fontSize: type.small, color: c.text2 }}>{t.k}</Text>
          </Card>
        </View>
      ))}
    </View>
  );
}

export const Section = ({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) => (
  <Card><H2>{title}</H2>{hint ? <P quiet>{hint}</P> : null}{children}</Card>
);
export const Status = ({ s }: { s: string | null | undefined }) => (s ? <Badge kind={/^(ok|active|sent|connected|approved|done|fixed|hired|paid|published|passed|confirmed)$/.test(s) ? 'ok' : /^(failed|bad|refused|cancelled|declined|broken|expired|suspended|mismatch)$/.test(s) ? 'bad' : /^(off|closed|paused|ended)$/.test(s) ? 'warn' : 'accent'}>{words(s)}</Badge> : null);

/** The answer of a call as a one line note under a form or a button. */
function useRun() {
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const run = useCallback(async (fn: () => Promise<Answer<unknown>>, done: string, then?: (d: unknown) => void) => {
    setBusy(true); setNote(null);
    const r = await fn();
    setBusy(false);
    if (r.ok) { success(); setNote({ ok: true, text: done }); then?.(r.data); } else setNote({ ok: false, text: r.error });
    return r.ok;
  }, []);
  return { busy, note, run, clear: () => setNote(null) };
}
const Said = ({ n }: { n: { ok: boolean; text: string } | null }) => (n ? <Note kind={n.ok ? 'ok' : 'bad'}>{n.text}</Note> : null);
const ask = (text: string, yes: string): Promise<boolean> => new Promise((res) => Alert.alert(text, undefined, [{ text: 'Cancel', style: 'cancel', onPress: () => res(false) }, { text: yes, onPress: () => res(true) }]));

/** One tap that makes a door write (or a custom call), after a confirmation when it changes something that is hard to undo. */
export function Act({ title, tier = 'admin', name, p = {}, done = 'Saved.', confirm, kind = 'quiet', call, onDone }: { title: string; tier?: Tier; name?: string; p?: Record<string, unknown>; done?: string; confirm?: string; kind?: 'primary' | 'accent' | 'quiet'; call?: () => Promise<Answer<unknown>>; onDone?: (d: unknown) => void }) {
  const { busy, note, run } = useRun();
  return (
    <View style={{ gap: space.xs }}>
      <Button title={title} kind={kind} busy={busy} onPress={async () => { if (confirm && !(await ask(confirm, title))) return; await run(call ?? (() => door.do(tier, name!, p)), done, onDone); }} />
      <Said n={note} />
    </View>
  );
}

/** A choice from a short list, opened as a sheet (the kit's picker). */
function Choice({ f, value, onChange }: { f: FieldDef; value: string; onChange: (v: string) => void }) {
  const [open, setOpen] = useState(false);
  const { c } = useTheme();
  const opts = f.kind === 'check' ? ([['true', 'On'], ['false', 'Off']] as Array<[string, string]>) : f.options ?? [];
  const cur = opts.find(([v]) => v === value)?.[1] ?? 'Choose';
  return (
    <View style={{ gap: space.xs }}>
      <Text style={{ fontSize: type.small, fontWeight: '600', color: c.text2 }}>{f.label}</Text>
      <Pressy onPress={() => setOpen(true)} label={`${f.label}: ${cur}`}>
        <View style={{ minHeight: 44, justifyContent: 'center', paddingHorizontal: space.m, borderRadius: 10, borderWidth: 1, borderColor: c.line, backgroundColor: c.card }}><Text style={{ color: c.text, fontSize: type.input }}>{cur}</Text></View>
      </Pressy>
      <Sheet open={open} onClose={() => setOpen(false)} title={f.label}>{opts.map(([v, l]) => <Row key={v} title={l} trailing={v === value ? 'Chosen' : undefined} onPress={() => { onChange(v); setOpen(false); }} />)}</Sheet>
    </View>
  );
}

export function Input({ f, value, onChange }: { f: FieldDef; value: string; onChange: (v: string) => void }) {
  if (f.kind === 'select' || f.kind === 'check') return <Choice f={f} value={value} onChange={onChange} />;
  const k = f.kind;
  return (
    <View>
      <Field label={f.required ? `${f.label} (needed)` : f.label} value={value} onChangeText={onChange} multiline={k === 'long'} style={k === 'long' ? { minHeight: 110, textAlignVertical: 'top' } : undefined}
        keyboardType={k === 'digits' ? 'decimal-pad' : k === 'email' ? 'email-address' : k === 'url' ? 'url' : 'default'} autoCapitalize={k === 'email' || k === 'url' || k === 'date' || k === 'datetime' ? 'none' : 'sentences'}
        placeholder={k === 'date' ? 'YYYY-MM-DD' : k === 'datetime' ? 'YYYY-MM-DDTHH:MM' : undefined} />
      {f.hint ? <P quiet>{f.hint}</P> : null}
    </View>
  );
}

/** A form that makes one door write, with the website's field names. It lists what is missing, keeps what was typed when the
 *  database refuses, and says the database's reason in plain words. */
export function Form({ fields, tier = 'admin', name, set, submit, done = 'Saved.', confirm, call, reset = true, onDone, children }: { fields: FieldDef[]; tier?: Tier; name?: string; set?: Record<string, unknown>; submit: string; done?: string; confirm?: string; call?: (p: Record<string, unknown>) => Promise<Answer<unknown>>; reset?: boolean; onDone?: (d: unknown) => void; children?: ReactNode }) {
  const [v, setV] = useState<Values>(() => initial(fields));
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
      {fields.map((f) => <Input key={f.key} f={f} value={v[f.key] ?? ''} onChange={(x) => setV((o) => ({ ...o, [f.key]: x }))} />)}
      {children}
      <Button title={submit} busy={busy} onPress={go} />
      <Said n={note} />
    </View>
  );
}

/** Share text (a CSV) through the phone's share sheet. */
export const shareText = (message: string, title: string) => Share.share({ message, title });
