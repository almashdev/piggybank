import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { PullActionsList } from '@almash/kit/native-app/PullActions';
import { Empty, Field, Note, Row, Screen, Skeleton } from '@almash/kit/native-app/ui';
import type { PullAction } from '@almash/kit/native-app/pull-actions';
import type { Answer } from '@almash/kit/native-app/api-core';

/** Load one answer with loading, error, refresh and offline states. Every screen uses it. */
export function useLoad<T>(fn: () => Promise<Answer<T>>, deps: unknown[] = []) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const reload = useCallback(async () => { setBusy(true); const r = await fn(); if (r.ok) { setData(r.data); setError(null); } else setError(r.error); setBusy(false); }, deps);
  useEffect(() => { Promise.resolve().then(reload); }, [reload]);
  return { data, error, busy, reload };
}

export type ListRow = { id: string | number; title: string; detail?: string; trailing?: string; onPress?: () => void };

/** A list screen: skeleton while loading, the error, an empty state, and PullActionsList (refresh, search, actions). */
export function ListScreen<T>({ load, rows, empty, actions, onAction, header, deps }: { load: () => Promise<Answer<T>>; rows: (d: T) => ListRow[]; empty: { title: string; body?: string }; actions?: PullAction[]; onAction?: (id: string) => void; header?: ReactNode; deps?: unknown[] }) {
  const { data, error, busy, reload } = useLoad(load, deps);
  const [q, setQ] = useState('');
  const [find, setFind] = useState(false);
  if (data === null && busy) return <Screen><Skeleton lines={6} /></Screen>;
  const all = data ? rows(data) : [];
  const shown = q ? all.filter((r) => `${r.title} ${r.detail ?? ''}`.toLowerCase().includes(q.toLowerCase())) : all;
  return (
    <PullActionsList data={shown} keyExtractor={(r: ListRow) => String(r.id)} onRefresh={reload} actions={actions} onAction={onAction ?? (() => {})} hasSearch onSearch={() => setFind(true)}
      header={<>{header}{find ? <Field label="Search" value={q} onChangeText={setQ} autoFocus returnKeyType="search" /> : null}{error ? <Note kind="bad">{error}</Note> : null}</>}
      ListEmptyComponent={<Empty title={empty.title} body={empty.body} />}
      renderItem={({ item }: { item: ListRow }) => <Row title={item.title} detail={item.detail} trailing={item.trailing} onPress={item.onPress} />} />
  );
}
