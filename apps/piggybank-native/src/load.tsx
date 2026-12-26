import { useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { NavigationContext } from '@react-navigation/native';
import { useBarSearch, type BarSearch } from '@almash/kit/native-app/bar';
import { useUnderBar } from './bar';
import type { PullAction } from '@almash/kit/native-app/pull-actions';
import type { Answer } from '@almash/kit/native-app/api-core';
import { PullActionsList } from './ui/PullActions';
import { Button, Empty, Field, Note, Row, Screen, Skeleton } from './ui/ui';
import { space, type, useTheme } from './ui/theme';
import { copyEra, recall, remember } from './offline';
import { onBackOnline, useAskAgain } from './online';
import { savedAt } from './account';

/** False while another tab or a screen on top hides this one, so it does not ask the server for nothing. */
export function useFocused(): boolean {
  const n = useContext(NavigationContext);
  const [on, setOn] = useState(() => n?.isFocused() ?? true);
  useEffect(() => {
    if (!n) return;
    const a = n.addListener('focus', () => setOn(true)), b = n.addListener('blur', () => setOn(false));
    return () => { a(); b(); };
  }, [n]);
  return on;
}

/**
 * Load one answer with loading, error, refresh and offline states. Every screen uses it. The newest question wins: an older,
 * slower answer never replaces it. It asks again when the person comes back to the screen and when the signal comes back.
 * `keep` names a sealed copy on the phone, shown at once and whenever there is no signal.
 */
export function useLoad<T>(fn: () => Promise<Answer<T>>, deps: unknown[] = [], keep?: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [fails, setFails] = useState(0);
  const [at, setAt] = useState<{ iso: string; copy: boolean } | null>(null);
  const turn = useRef(0), alive = useRef(true), done = useRef(0), failed = useRef(false);
  const nav = useContext(NavigationContext);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(async () => {
    const mine = ++turn.current, era = copyEra();
    setBusy(true);
    if (keep && done.current === 0) void recall<T>(keep).then((c) => { if (c && alive.current && mine === turn.current && done.current === 0) { setData(c.data); setAt({ iso: c.at, copy: true }); } });
    let r: Answer<T>;
    try { r = await fn(); } catch { r = { ok: false, code: 'refused', error: 'Something went wrong. Try again.' }; }
    if (!alive.current || mine !== turn.current) return;
    failed.current = !r.ok; const lost = !r.ok && r.code === 'offline'; setFails((n) => (lost ? n + 1 : 0));
    if (r.ok) { done.current = Date.now(); setData(r.data); setError(null); setAt({ iso: new Date().toISOString(), copy: false }); if (keep) void remember(keep, r.data, era); } else { setError(r.error); setAt((a) => (a ? { ...a, copy: true } : a)); }
    setBusy(false);
  }, [...deps, keep]);
  useEffect(() => { void Promise.resolve().then(reload); }, [reload]);
  useEffect(() => onBackOnline(() => { if (failed.current) void reload(); }), [reload]);
  useAskAgain(fails, reload);
  useEffect(() => nav?.addListener('focus', () => { if (failed.current || (done.current && Date.now() - done.current > 1500)) void reload(); }), [nav, reload]);
  return { data, error, busy, reload, at };
}

/** When the shown answer is a copy from earlier: from when, and how to ask again. */
export function Saved({ at, error, reload, always }: { at: { iso: string; copy: boolean } | null; error: string | null; reload: () => unknown; always?: boolean }) {
  const { c } = useTheme();
  if (error) return <View style={{ gap: space.s }}><Note kind="bad">{at ? `${error} This is the copy from ${savedAt(at.iso)}.` : error}</Note><Button title="Try again" kind="quiet" onPress={async () => { await reload(); }} /></View>;
  return at && (always || at.copy) ? <Text style={{ color: c.text2, fontSize: type.small }}>{`Updated ${savedAt(at.iso)}`}</Text> : null;
}

export type ListRow = { id: string | number; title: string; detail?: string; trailing?: string; state?: string; tone?: 'ok' | 'bad' | 'warn'; lead?: ReactNode; onPress?: () => void; group?: string; /** how many lines the title may take; the words under it get one more */ lines?: number };

export const rowHas = (r: ListRow, q: string): boolean => `${r.title} ${r.detail ?? ''} ${r.state ?? ''}`.toLowerCase().includes(q.toLowerCase());
/** A list screen: skeleton while loading, the error, an empty state, and PullActionsList (refresh, search, actions). The search stands
 *  in the bar at the top; `find` is a search of the server in its place. Rows with a `group` stand under it. */
export function ListScreen<T>({ load, rows, empty, actions, onAction, header, deps, keep, search = true, refresh = true, find: ask, onSearch }: { find?: BarSearch; /** what is typed in the list's own search */ onSearch?: (q: string) => void; load: () => Promise<Answer<T>>; rows: (d: T) => ListRow[]; empty: { title: string; body?: string }; actions?: PullAction[]; onAction?: (id: string) => void; header?: ReactNode; deps?: unknown[]; keep?: string; search?: boolean; refresh?: boolean }) {
  const { c } = useTheme();
  const { data, error, busy, reload, at } = useLoad(load, deps, keep);
  const [q, setText] = useState(''), setQ = (v: string) => { setText(v); onSearch?.(v); };
  const [find, setFind] = useState(false);
  const inBar = useUnderBar() && refresh;
  useBarSearch(ask ?? (inBar && search ? { placeholder: 'Search this list', value: q, onChange: setQ } : null));
  const all = data ? rows(data) : [];
  const shown = q ? all.filter((r) => rowHas(r, q)) : all;
  const first = data === null && busy;
  if (first && !header) return <Screen><Skeleton rows={6} height={52} /></Screen>;
  return (
    <PullActionsList data={shown} keyExtractor={(r: ListRow) => String(r.id)} onRefresh={reload} actions={actions} onAction={onAction ?? (() => {})} hasSearch={search && !inBar} onSearch={() => setFind(true)} bar={refresh}
      contentContainerStyle={{ padding: space.l }}
      header={<View style={{ gap: space.m }}>{header}{find ? <Field label="Search this list" value={q} onChangeText={setQ} autoFocus autoCapitalize="none" returnKeyType="search" /> : null}<Saved at={at} error={error} reload={reload} /></View>}
      ListEmptyComponent={first ? <View style={{ paddingTop: space.l }}><Skeleton rows={6} height={52} /></View> : data === null ? undefined : q ? <Empty title="Nothing matches" body="Try another word, or clear the search." /> : <Empty title={empty.title} body={empty.body} />}
      renderItem={({ item, index }: { item: ListRow; index: number }) => <>
        {item.group && item.group !== shown[index - 1]?.group ? <Text accessibilityRole="header" style={{ color: c.text2, fontSize: type.small, fontWeight: '700', paddingTop: space.l }}>{item.group}</Text> : null}
        <Row title={item.title} detail={item.detail} trailing={item.trailing} state={item.state} tone={item.tone} lead={item.lead} lines={item.lines} onPress={item.onPress} /></>} />
  );
}
