import { askRow } from '@almash/kit/native-app/row-first';
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useSavedFields } from '@almash/kit/native-app/useSavedFields';
import { AppState, Text, View } from 'react-native';
import type { Answer } from '@almash/kit/native-app/api-core';
import type { BarSearch } from '@almash/kit/native-app/bar';
import { FormVoice } from '@almash/kit/native-app/voice-slot';
import type { PullAction } from '@almash/kit/native-app/pull-actions';
import { Badge, Button, Card, Empty, Field, H1, H2, Note, P, Row, Said, Screen, Sheet, Skeleton, success } from '../../ui/ui';
import { radius, space, type, useTheme } from '../../ui/theme';
import { door, type Tier } from '../../session';
import { PickMany, type BulkChoice } from '../../ui/pick';
import { ListScreen, rowHas, Saved, useFocused, useLoad, type ListRow } from '../../load';
import { Chip } from '../../ui/PullActions';
import { DateField, PickField } from '../../ui/pickers';
import { fillReply, firstName, formValues, hasGap, label, routeFor, type Fld } from '../../staff';
import { spoken } from '../../voice';
import { useNav } from '../../nav';
import { useAuth } from '../../auth';
import { placeOf, sitePath } from '../../links';
import { staffApi } from './api';

// The pieces every team screen is made of, so each screen file stays a short description of its page: the same reads and
// writes by name as the site's page, a form that calls the door, a list with the pull tray, and a live refresh.

/** The site's Live component: ask the database for the topics' version every 10 seconds while the app is open and reload when it moves. */
export function useLive(topics: string[], reload: () => unknown) {
  const last = useRef<number | null>(null);
  const on = useFocused();
  const key = topics.join(',');
  const again = useRef(reload);
  useEffect(() => { again.current = reload; });
  useEffect(() => {
    if (!key || !on) return;   // a page behind another one asks for nothing
    let live = true;
    const check = async () => {
      if (AppState.currentState !== 'active') return;
      const r = await door.read<{ v: number }>('staff', 'live', { topics: key.split(',') });
      if (!live || !r.ok) return;
      if (last.current !== null && r.data?.v !== last.current) void again.current();
      last.current = r.data?.v ?? null;
    };
    void check();
    const t = setInterval(check, 10_000);
    return () => { live = false; clearInterval(t); };
  }, [key, on]);
}

/** A page's title and purpose line, the site's Head. */
export function Head({ title, purpose }: { title: string; purpose?: string }) {
  return <View style={{ gap: space.xs }}><H1>{title}</H1>{purpose ? <P quiet>{purpose}</P> : null}</View>;
}

/** The site's Tabs: a row of filter choices. */
export function Tabs({ value, options, onChange, name }: { value: string; options: Array<[string, string]>; onChange: (v: string) => void; name?: string }) {
  return (
    <View accessibilityRole="radiogroup" accessibilityLabel={name} style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
      {options.map(([v, l]) => <Chip key={v || 'all'} role="radio" label={l} selected={v === value} onPress={() => onChange(v)} />)}
    </View>
  );
}

export { Tiles } from '../../ui/Tiles';
export { Fold } from '../../ui/Fold';

/** A message bubble: the other person's on the left, the team's on the right. */
export function Bubble({ out, body, meta, children }: { out?: boolean; body: string; meta: string; children?: ReactNode }) {
  const { c } = useTheme();
  return (
    <View style={{ alignSelf: out ? 'flex-end' : 'flex-start', maxWidth: '88%', padding: space.m, gap: 2, borderRadius: radius.outer, backgroundColor: out ? c.ink : c.surface }}>
      <Text selectable style={{ color: out ? c.onInk : c.text, fontSize: type.body }}>{body}</Text>
      {children}
      <Text style={{ color: out ? c.onInk : c.text2, fontSize: type.small }}>{meta}</Text>
    </View>
  );
}

export function Section({ title, hint, children }: { title: string; hint?: string; children?: ReactNode }) {
  if (!hint && !children) return <View style={{ marginTop: space.m }}><H2>{title}</H2></View>;   // a heading over the rows below it is no card of its own
  return <Card><H2>{title}</H2>{hint ? <P quiet>{hint}</P> : null}{children}</Card>;
}

/** A status word as a badge: green for good states, amber for waiting, red for failures. */
export function Status({ s }: { s: string | null | undefined }) {
  if (!s) return null;
  const kind = /^(ok|active|published|passed|sent|done|connected|won|approved|restored|resolved)$/.test(s) ? 'ok' : /^(urgent|failed|lost|blocked|hot|late|spam|expired|refused|missed|legal_hold|declined)$/.test(s) ? 'bad' : /^(new|waiting|needs a person|open|requested|pending|queued|review|changes|draft|warm|scheduled)$/.test(s) ? 'warn' : 'accent';
  return <Badge kind={kind}>{label(s)}</Badge>;
}

export type FormField = Fld & { label: string; options?: Array<[string, string]>; initial?: string; placeholder?: string; hint?: string };

/** A choice (the site's select): a few options as chips, a longer list as a picker. */
export function Choice({ label, value, options, onChange }: { label: string; value: string; options: Array<[string, string]>; onChange: (v: string) => void }) {
  const { c } = useTheme();
  if (options.length > 5) return <PickField label={label} value={value} options={options} onChange={onChange} />;
  return (
    <View style={{ gap: space.xs }}>
      <Text style={{ color: c.text2, fontSize: type.small, fontWeight: '600' }}>{label}</Text>
      <Tabs name={label} value={value} options={options} onChange={onChange} />
    </View>
  );
}

/**
 * A door write as a form: the visible fields, hidden values in `set`, the same door name the site's page posts. The
 * database decides; its refusal shows in words. `via` sends a reply that also needs the Telegram message or the email.
 */
export function DoForm({ tier = 'staff', name, via, set = {}, fields = [], submit, done = 'Saved.', confirm, kind = 'primary', onDone, reset = true, replies, send, next }: {
  tier?: Tier; name: string; via?: 'act'; set?: Record<string, unknown>; fields?: FormField[]; submit: string; done?: string; confirm?: string; kind?: 'primary' | 'accent' | 'quiet'; onDone?: () => void; reset?: boolean; replies?: Replies;
  /** a call that is not a door name */ send?: (p: Record<string, unknown>) => Promise<Answer<unknown>>; /** "Send and next": opens the next one after the reply went out */ next?: () => void;
}) {
  const init = () => Object.fromEntries(fields.map((f) => [f.name, f.initial ?? (f.kind === 'bool' ? 'false' : f.kind === 'select' ? (f.options?.[0]?.[0] ?? '') : '')]));
  const [v, setV] = useState<Record<string, string>>(init);
  useSavedFields(init(), setV);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  const run = async (onward = false) => {
    const gone = fields.filter((x) => x.required && x.kind !== 'bool' && !(v[x.name] ?? '').trim()).map((x) => x.label);
    if (gone.length) return setMsg({ kind: 'bad', text: `Fill in: ${gone.join(', ')}.` });
    if (replies && hasGap(v.body ?? '')) return setMsg({ kind: 'bad', text: 'Fill in the part in curly brackets first.' });
    const f = formValues(fields, v);
    if (!f.ok) return setMsg({ kind: 'bad', text: f.error });
    setBusy(true); setMsg(null);
    const p = { ...f.p, ...set };
    const r: Answer<unknown> = send ? await send(p) : via === 'act' ? await staffApi.act(name as 'inbox_reply', p) : await door.do(tier, name, p);
    setBusy(false);
    if (r.ok) { success(); setMsg({ kind: 'ok', text: (send && (r.data as { say?: string } | null)?.say) || done }); if (reset) setV(init()); if (onward) next?.(); else onDone?.(); } else setMsg({ kind: 'bad', text: r.error });
  };
  const ask = confirm ? { title: submit, body: confirm, yes: submit } : undefined;
  return (
    <View style={{ gap: space.m }}>
      <FormVoice fields={spoken(fields, (f) => f.name)} values={v} onFill={(got) => setV((o) => ({ ...o, ...got }))} />
      {replies?.rows.length ? <PickField label="Use a saved reply" value="" placeholder="Saved replies" options={replies.rows.map((r) => [r.id, r.topic])} onChange={(id) => { const r = replies.rows.find((x) => x.id === id); if (r) setV((o) => ({ ...o, body: fillReply(o.body ?? '', r.body, replies.vars) })); }} /> : null}
      {fields.map((f) => {
        const set1 = (x: string) => setV((o) => ({ ...o, [f.name]: x }));
        if (f.kind === 'select') return <Choice key={f.name} label={f.label} value={v[f.name] ?? ''} options={f.options ?? []} onChange={set1} />;
        if (f.kind === 'bool') return <Choice key={f.name} label={f.label} value={v[f.name] ?? 'false'} options={f.options ?? [['true', 'Yes'], ['false', 'No']]} onChange={set1} />;
        if (f.kind === 'date' || f.kind === 'datetime') return <DateField key={f.name} label={f.label} value={v[f.name] ?? ''} onChange={set1} time={f.kind === 'datetime'} />;
        const long = f.kind === 'long';
        return (
          <Field key={f.name} label={f.label} value={v[f.name] ?? ''} onChangeText={set1} placeholder={f.placeholder} maxLength={f.max}
            multiline={long} numberOfLines={long ? 4 : 1} style={long ? { minHeight: 110, textAlignVertical: 'top' } : undefined}
            keyboardType={f.kind === 'number' ? 'numeric' : f.kind === 'decimal' ? 'decimal-pad' : f.kind === 'signed' ? 'numbers-and-punctuation' : f.kind === 'url' ? 'url' : f.kind === 'email' ? 'email-address' : 'default'} autoCapitalize={f.kind === 'url' || f.kind === 'email' ? 'none' : 'sentences'} />
        );
      })}
      <Button title={submit} kind={kind} busy={busy} confirm={ask} onPress={() => run()} />
      {next ? <Button title="Send and next" kind="quiet" disabled={busy} onPress={() => run(true)} /> : null}
      {msg ? <Said ok={msg.kind === 'ok'}>{msg.text}</Said> : null}
    </View>
  );
}

type Replies = { rows: Array<{ id: string; topic: string; body: string }>; vars: { name?: string; case?: string } };
/** A reply box: DoForm with the team's saved replies above its `body` field, like the site's. `who` is the person's name when it is
 *  known. No picker shows when there are no replies or the role has none. */
export function ReplyForm({ who, caseNo, ...form }: Omit<Parameters<typeof DoForm>[0], 'replies'> & { who?: string | null; caseNo?: string }) {
  const { data } = useLoad(() => door.read<Replies['rows']>('staff', 'saved_replies'));
  return <DoForm {...form} replies={{ rows: data ?? [], vars: { name: firstName(who), case: caseNo } }} />;
}

/** A one tap door write (Claim, Done, Close chat). */
export const Tap = ({ title, name, set, tier, done, confirm, kind = 'quiet', onDone }: { title: string; name: string; set?: Record<string, unknown>; tier?: Tier; done?: string; confirm?: string; kind?: 'primary' | 'accent' | 'quiet'; onDone?: () => void }) =>
  <DoForm name={name} set={set} tier={tier} submit={title} done={done} confirm={confirm} kind={kind} onDone={onDone} reset={false} />;

/** One screen from one read: skeleton, error with a retry, then the page. Refreshes by itself when the topics move. */
export function Page<T>({ load, topics, deps, children, empty, talk }: { talk?: boolean; load: () => Promise<Answer<T>>; topics?: string[]; deps?: unknown[]; children: (d: T, reload: () => void) => ReactNode; empty?: { title: string; body?: string } }) {
  const { data, error, busy, reload, at } = useLoad(load, deps);
  useLive(topics ?? [], useCallback(() => { if (topics?.length) void reload(); }, [reload, topics]));
  if (data === null && busy) return <Screen><Skeleton lines={6} /></Screen>;
  if (data === null) return <Screen>{error ? <Note kind="bad">{error}</Note> : empty ? <Empty title={empty.title} body={empty.body} /> : null}<Button title="Try again" kind="quiet" onPress={reload} /></Screen>;
  return <Screen key="page" talk={talk}><Saved at={at} error={error} reload={reload} />{children(data, reload)}</Screen>;
}

type FilterSpec = { value: string; options: Array<[string, string]>; onChange: (v: string) => void };
type More = FilterSpec & { title: string };
/**
 * A list page: the site's table as rows, with the pull tray (refresh, search, Filter, New), a skeleton, the empty line and
 * the error. `topics` refreshes it when the site's live version moves, like the site's Live component.
 */
export function StaffList<T>({ title, purpose, load, rows, empty, topics, filter, more, add, extra, deps = [], onAction, actions = [], find, pick }: {
  /** one action on several rows of the list as it is filtered now */ pick?: { title: string; choices: BulkChoice[] };
  /** a search of the server in place of the list's own */ find?: BarSearch;
  title: string; purpose: string; load: () => Promise<Answer<T>>; rows: (d: T) => ListRow[]; empty: string; topics?: string[]; filter?: FilterSpec;
  /** more filters and the order, each behind a button (three or more behind one): two rows of buttons read as one */ more?: More | More[];
  add?: { title: string; fields: FormField[]; name: string; set?: Record<string, unknown>; submit: string; done: string };
  extra?: ReactNode; deps?: unknown[]; actions?: PullAction[]; onAction?: (id: string) => void;
}) {
  const [tick, setTick] = useState(0);
  const [sheet, setSheet] = useState<string | null>(null);
  const bump = useCallback(() => setTick((n) => n + 1), []);
  const [got, setGot] = useState<T | null>(null), [typed, setTyped] = useState('');
  const ask = async () => { const r = await load(); if (r.ok) setGot(r.data); return r; };
  useLive(topics ?? [], useCallback(() => { if (topics?.length) bump(); }, [topics, bump]));
  const mores = more ? [more].flat() : [], picked = mores.filter((m) => m.value !== m.options[0]?.[0]).map((m) => m.options.find(([v]) => v === m.value)?.[1]).join(', ');
  const tray: PullAction[] = [...(add ? [{ id: 'new', label: 'New' }] : []), ...actions, ...(pick ? [{ id: 'pick', label: 'Select several' }] : [])];
  return (
    <>
      <ListScreen find={find} onSearch={setTyped} load={pick ? ask : load} rows={rows} empty={{ title: empty }} deps={[...deps, tick]} actions={tray}
        onAction={(id) => { if (id === 'new' && add) setSheet('new'); else if (id === 'pick') setSheet('pick'); else onAction?.(id); }}
        header={<View style={{ gap: space.m }}><Head title={title} purpose={purpose} />{filter ? <Tabs value={filter.value} options={filter.options} onChange={filter.onChange} /> : null}{extra}{mores.length > 2 ? <View style={{ flexDirection: 'row' }}><Chip icon="filter" label={`Filter and order${picked ? `: ${picked}` : ''}`} onPress={() => setSheet('all')} /></View> : mores.length ? <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>{mores.map((m) => <Chip key={m.title} icon="filter" label={`${m.title}: ${m.options.find(([v]) => v === m.value)?.[1] ?? m.value}`} onPress={() => setSheet(m.title)} />)}</View> : null}</View>} />
      {mores.length > 2 ? <Sheet open={sheet === 'all'} onClose={() => setSheet(null)} title="Filter and order">{mores.map((m) => <PickField key={m.title} label={m.title} value={m.value} options={m.options} onChange={m.onChange} />)}<Button title="Show the list" onPress={() => setSheet(null)} /></Sheet> : mores.map((m) => <Sheet key={m.title} open={sheet === m.title} onClose={() => setSheet(null)} title={m.title}>{m.options.map(([v, l]) => <Row key={v} title={l} trailing={v === m.value ? 'Chosen' : undefined} onPress={() => { m.onChange(v); setSheet(null); }} />)}</Sheet>)}
      {pick ? <PickMany open={sheet === 'pick'} onClose={() => setSheet(null)} title={pick.title} choices={pick.choices} onDone={bump} rows={got ? rows(got).filter((r) => rowHas(r, typed)).map((r) => ({ id: String(r.id), title: r.title, detail: r.detail })) : []} /> : null}
      {add ? <Sheet open={sheet === 'new'} onClose={() => setSheet(null)} title={add.title}><DoForm name={add.name} set={add.set} fields={add.fields} submit={add.submit} done={add.done} onDone={() => { bump(); setSheet(null); }} /></Sheet> : null}
    </>
  );
}


/** A team page that was opened: the alerts that point at it are seen for this person, on the website and on every phone of theirs. */
export function alertOpened(url: string | null | undefined): void {
  const path = url ? sitePath(url) : null;
  if (path && /^\/(staff|admin)\//.test(path)) void door.read('staff', 'alert_opened', { path }).catch(() => {});
}

/** Open the screen a site address points to (a to-do's link, an alert, a search hit). Nothing happens when the app has no such screen. */
export function useGo(): (url: string | null | undefined) => void {
  const { push } = useNav();
  const { go } = useAuth();
  // a team page opens on top; any other address (an Admin page) opens in its own portal
  return useCallback((url) => { alertOpened(url); askRow(url); const r = routeFor(url); if (r) return push(r.name, r.params); const p = placeOf(url); if (p) go(p); }, [push, go]);
}
