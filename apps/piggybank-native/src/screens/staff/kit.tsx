import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { Alert, AppState, Text, View } from 'react-native';
import type { Answer } from '@almash/kit/native-app/api-core';
import type { PullAction } from '@almash/kit/native-app/pull-actions';
import { Badge, Button, Card, Empty, Field, H1, H2, Note, P, Pressy, Screen, Sheet, Skeleton, success } from '@almash/kit/native-app/ui';
import { radius, space, type, useTheme } from '@almash/kit/native-app/theme';
import { door, type Tier } from '../../session';
import { ListScreen, useLoad, type ListRow } from '../../load';
import { formValues, routeFor, type Fld } from '../../staff';
import { useNav } from '../../nav';
import { staffApi } from './api';

// The pieces every team screen is made of, so each screen file stays a short description of its page: the same reads and
// writes by name as the site's page, a form that calls the door, a list with the pull tray, and a live refresh.

/** The site's Live component: ask the database for the topics' version every 10 seconds while the app is open and reload when it moves. */
export function useLive(topics: string[], reload: () => unknown) {
  const last = useRef<number | null>(null);
  const key = topics.join(',');
  useEffect(() => {
    if (!key) return;
    let on = true;
    const check = async () => {
      if (AppState.currentState !== 'active') return;
      const r = await door.read<{ v: number }>('staff', 'live', { topics: key.split(',') });
      if (!on || !r.ok) return;
      if (last.current !== null && r.data.v !== last.current) void reload();
      last.current = r.data.v;
    };
    void check();
    const t = setInterval(check, 10_000);
    return () => { on = false; clearInterval(t); };
  }, [key, reload]);
}

/** A page's title and purpose line, the site's Head. */
export function Head({ title, purpose }: { title: string; purpose?: string }) {
  return <View style={{ gap: space.xs }}><H1>{title}</H1>{purpose ? <P quiet>{purpose}</P> : null}</View>;
}

/** The site's Tabs: a row of filter choices. */
export function Tabs({ value, options, onChange }: { value: string; options: Array<[string, string]>; onChange: (v: string) => void }) {
  const { c } = useTheme();
  return (
    <View accessibilityRole="tablist" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
      {options.map(([v, l]) => (
        <Pressy key={v || 'all'} role="tab" label={l} onPress={() => onChange(v)}>
          <View style={{ minHeight: 36, maxWidth: '100%', paddingHorizontal: space.m, justifyContent: 'center', borderRadius: 999, backgroundColor: v === value ? c.ink : c.surface }}>
            <Text style={{ color: v === value ? c.onInk : c.text, fontSize: type.small, fontWeight: '600' }}>{l}</Text>
          </View>
        </Pressy>
      ))}
    </View>
  );
}

/** The site's Tiles: a number and what it counts; a tile with onPress opens that page. */
export function Tiles({ items }: { items: Array<{ k: string; v: string | number; warn?: boolean; onPress?: () => void }> }) {
  const { c } = useTheme();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.s }}>
      {items.map((t) => {
        const body = (
          <View style={{ minWidth: 150, flexGrow: 1, padding: space.m, borderRadius: radius.outer, borderWidth: 1, borderColor: t.warn ? c.warn : c.line, backgroundColor: c.card, gap: 2 }}>
            <Text style={{ color: t.warn ? c.warn : c.text, fontSize: type.h1, fontWeight: '700' }}>{t.v}</Text>
            <Text style={{ color: c.text2, fontSize: type.small }}>{t.k}</Text>
          </View>
        );
        return t.onPress ? <Pressy key={t.k} onPress={t.onPress} label={`${t.k}: ${t.v}`} role="link" style={{ flexGrow: 1 }}>{body}</Pressy> : <View key={t.k} style={{ flexGrow: 1 }}>{body}</View>;
      })}
    </View>
  );
}

/** A message bubble: the other person's on the left, the team's on the right. */
export function Bubble({ out, body, meta }: { out?: boolean; body: string; meta: string }) {
  const { c } = useTheme();
  return (
    <View style={{ alignSelf: out ? 'flex-end' : 'flex-start', maxWidth: '88%', padding: space.m, gap: 2, borderRadius: radius.outer, backgroundColor: out ? c.ink : c.surface }}>
      <Text selectable style={{ color: out ? c.onInk : c.text, fontSize: type.body }}>{body}</Text>
      <Text style={{ color: out ? c.onInk : c.text2, fontSize: 12, opacity: 0.85 }}>{meta}</Text>
    </View>
  );
}

export function Section({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return <Card><H2>{title}</H2>{hint ? <P quiet>{hint}</P> : null}{children}</Card>;
}

/** A status word as a badge: green for good states, amber for waiting, red for failures. */
export function Status({ s }: { s: string | null | undefined }) {
  if (!s) return null;
  const kind = /^(ok|active|published|passed|sent|done|connected|won|approved|restored|resolved)$/.test(s) ? 'ok' : /^(urgent|failed|lost|blocked|hot|late|spam|expired|refused|missed|legal_hold|declined)$/.test(s) ? 'bad' : /^(new|waiting|open|requested|pending|queued|review|changes|draft|warm|scheduled)$/.test(s) ? 'warn' : 'accent';
  return <Badge kind={kind}>{s.replace(/_/g, ' ')}</Badge>;
}

export type FormField = Fld & { label: string; options?: Array<[string, string]>; initial?: string; placeholder?: string; hint?: string };

/** A choice among a few options (the site's select), shown as chips. */
export function Choice({ label, value, options, onChange }: { label: string; value: string; options: Array<[string, string]>; onChange: (v: string) => void }) {
  const { c } = useTheme();
  return (
    <View style={{ gap: space.xs }}>
      <Text style={{ color: c.text2, fontSize: type.small, fontWeight: '600' }}>{label}</Text>
      <Tabs value={value} options={options} onChange={onChange} />
    </View>
  );
}

/**
 * A door write as a form: the visible fields, hidden values in `set`, the same door name the site's page posts. The
 * database decides; its refusal shows in words. `via` sends a reply that also needs the Telegram message or the email.
 */
export function DoForm({ tier = 'staff', name, via, set = {}, fields = [], submit, done = 'Saved.', confirm, kind = 'primary', onDone, reset = true }: {
  tier?: Tier; name: string; via?: 'act'; set?: Record<string, unknown>; fields?: FormField[]; submit: string; done?: string; confirm?: string; kind?: 'primary' | 'accent' | 'quiet'; onDone?: () => void; reset?: boolean;
}) {
  const init = () => Object.fromEntries(fields.map((f) => [f.name, f.initial ?? (f.kind === 'bool' ? 'false' : f.kind === 'select' ? (f.options?.[0]?.[0] ?? '') : '')]));
  const [v, setV] = useState<Record<string, string>>(init);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ kind: 'ok' | 'bad'; text: string } | null>(null);
  const run = async () => {
    const f = formValues(fields, v);
    if (!f.ok) return setMsg({ kind: 'bad', text: f.error });
    setBusy(true); setMsg(null);
    const p = { ...f.p, ...set };
    const r: Answer<unknown> = via === 'act' ? await staffApi.act(name as 'inbox_reply', p) : await door.do(tier, name, p);
    setBusy(false);
    if (r.ok) { success(); setMsg({ kind: 'ok', text: done }); if (reset) setV(init()); onDone?.(); } else setMsg({ kind: 'bad', text: r.error });
  };
  const go = () => (confirm ? Alert.alert(submit, confirm, [{ text: 'Cancel', style: 'cancel' }, { text: submit, style: kind === 'quiet' ? 'destructive' : 'default', onPress: () => { void run(); } }]) : run());
  return (
    <View style={{ gap: space.m }}>
      {fields.map((f) => {
        const set1 = (x: string) => setV((o) => ({ ...o, [f.name]: x }));
        if (f.kind === 'select') return <Choice key={f.name} label={f.label} value={v[f.name] ?? ''} options={f.options ?? []} onChange={set1} />;
        if (f.kind === 'bool') return <Choice key={f.name} label={f.label} value={v[f.name] ?? 'false'} options={[['true', 'Yes'], ['false', 'No']]} onChange={set1} />;
        const long = f.kind === 'long';
        return (
          <Field key={f.name} label={f.label} value={v[f.name] ?? ''} onChangeText={set1} placeholder={f.placeholder ?? (f.kind === 'date' ? 'YYYY-MM-DD' : f.kind === 'datetime' ? 'YYYY-MM-DDTHH:MM' : undefined)} maxLength={f.max}
            multiline={long} numberOfLines={long ? 4 : 1} style={long ? { minHeight: 110, textAlignVertical: 'top' } : undefined}
            keyboardType={f.kind === 'number' ? 'numeric' : f.kind === 'decimal' ? 'decimal-pad' : f.kind === 'url' ? 'url' : 'default'} autoCapitalize={f.kind === 'url' || f.kind === 'date' ? 'none' : 'sentences'} />
        );
      })}
      <Button title={submit} kind={kind} busy={busy} onPress={go} />
      {msg ? <Note kind={msg.kind}>{msg.text}</Note> : null}
    </View>
  );
}

/** A one tap door write (Claim, Done, Close chat). */
export const Tap = ({ title, name, set, tier, done, confirm, kind = 'quiet', onDone }: { title: string; name: string; set?: Record<string, unknown>; tier?: Tier; done?: string; confirm?: string; kind?: 'primary' | 'accent' | 'quiet'; onDone?: () => void }) =>
  <DoForm name={name} set={set} tier={tier} submit={title} done={done} confirm={confirm} kind={kind} onDone={onDone} reset={false} />;

/** One screen from one read: skeleton, error with a retry, then the page. Refreshes by itself when the topics move. */
export function Page<T>({ load, topics, deps, children, empty }: { load: () => Promise<Answer<T>>; topics?: string[]; deps?: unknown[]; children: (d: T, reload: () => void) => ReactNode; empty?: { title: string; body?: string } }) {
  const { data, error, busy, reload } = useLoad(load, deps);
  useLive(topics ?? [], useCallback(() => { if (topics?.length) void reload(); }, [reload, topics]));
  if (data === null && busy) return <Screen><Skeleton lines={6} /></Screen>;
  if (data === null) return <Screen>{error ? <Note kind="bad">{error}</Note> : empty ? <Empty title={empty.title} body={empty.body} /> : null}<Button title="Try again" kind="quiet" onPress={reload} /></Screen>;
  return <Screen>{error ? <Note kind="bad">{error}</Note> : null}{children(data, reload)}</Screen>;
}

type FilterSpec = { value: string; options: Array<[string, string]>; onChange: (v: string) => void };
/**
 * A list page: the site's table as rows, with the pull tray (refresh, search, Filter, New), a skeleton, the empty line and
 * the error. `topics` refreshes it when the site's live version moves, like the site's Live component.
 */
export function StaffList<T>({ title, purpose, load, rows, empty, topics, filter, add, extra, deps = [], onAction, actions = [] }: {
  title: string; purpose: string; load: () => Promise<Answer<T>>; rows: (d: T) => ListRow[]; empty: string; topics?: string[]; filter?: FilterSpec;
  add?: { title: string; fields: FormField[]; name: string; set?: Record<string, unknown>; submit: string; done: string };
  extra?: ReactNode; deps?: unknown[]; actions?: PullAction[]; onAction?: (id: string) => void;
}) {
  const [tick, setTick] = useState(0);
  const [sheet, setSheet] = useState<null | 'filter' | 'new'>(null);
  const bump = useCallback(() => setTick((n) => n + 1), []);
  useLive(topics ?? [], useCallback(() => { if (topics?.length) bump(); }, [topics, bump]));
  const tray: PullAction[] = [...(filter ? [{ id: 'filter', label: 'Filter' }] : []), ...(add ? [{ id: 'new', label: 'New' }] : []), ...actions];
  return (
    <>
      <ListScreen load={load} rows={rows} empty={{ title: empty }} deps={[...deps, tick]} actions={tray}
        onAction={(id) => { if (id === 'filter') setSheet('filter'); else if (id === 'new') setSheet('new'); else onAction?.(id); }}
        header={<View style={{ padding: space.l, gap: space.m }}><Head title={title} purpose={purpose} />{filter ? <Tabs value={filter.value} options={filter.options} onChange={filter.onChange} /> : null}{extra}</View>} />
      {filter ? <Sheet open={sheet === 'filter'} onClose={() => setSheet(null)} title="Filter"><Tabs value={filter.value} options={filter.options} onChange={(v) => { filter.onChange(v); setSheet(null); }} /></Sheet> : null}
      {add ? <Sheet open={sheet === 'new'} onClose={() => setSheet(null)} title={add.title}><DoForm name={add.name} set={add.set} fields={add.fields} submit={add.submit} done={add.done} onDone={() => { bump(); setSheet(null); }} /></Sheet> : null}
    </>
  );
}


/** Open the screen a site address points to (a to-do's link, an alert, a search hit). Nothing happens when the app has no such screen. */
export function useGo(): (url: string | null | undefined) => void {
  const { push } = useNav();
  return useCallback((url) => { const r = routeFor(url); if (r) push(r.name, r.params); }, [push]);
}
