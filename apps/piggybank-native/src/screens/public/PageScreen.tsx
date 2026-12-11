import { useEffect, useMemo, useState } from 'react';
import { Text, View } from 'react-native';
import { PullActionsList } from '@almash/kit/native-app/PullActions';
import type { PullAction } from '@almash/kit/native-app/pull-actions';
import { Button, Empty, Field, Note, Reveal, Screen, Skeleton } from '@almash/kit/native-app/ui';
import { space, type, useTheme } from '@almash/kit/native-app/theme';
import { filterBlocks, type Block, type Crumb, type PageOut } from '../../blocks';
import { BlockView } from './BlockRenderer';
import { Footer } from './Footer';
import { beacon, pub, useOpen, useTelegram } from './store';

// One screen for every public page. The server answers GET /page<path> with blocks; this loads them (skeleton, error, a
// last copy when offline), lets a pull-down refresh, search the page or open the tray, and ends with the site footer.
const last = new Map<string, PageOut>();
const ACTIONS: PullAction[] = [{ id: 'bot', label: 'Open the bot' }, { id: 'search', label: 'Search the site' }, { id: 'contact', label: 'Contact' }];
type Row = { id: string; kind: 'crumbs' | 'block' | 'footer'; crumbs?: Crumb[]; block?: Block; i?: number };

function Crumbs({ trail }: { trail: Crumb[] }) {
  const { c } = useTheme();
  const open = useOpen();
  return (
    <View accessibilityRole="header" style={{ flexDirection: 'row', flexWrap: 'wrap', gap: space.xs }}>
      {trail.map((t, i) => <Text key={i} onPress={t.path ? () => open(t.path!) : undefined} style={{ color: t.path ? c.ink : c.text2, fontSize: type.small }}>{t.label}{i < trail.length - 1 ? '  /' : ''}</Text>)}
    </View>
  );
}

function NotFoundView({ path }: { path: string }) {
  const open = useOpen();
  const tg = useTelegram(path);
  return <View style={{ gap: space.m }}><Empty title="Page not found" body="This address does not lead to a page. Try the search, or ask in the bot." /><Button title="Search the site" onPress={() => open('/search')} /><Button title="Open the bot  →" kind="quiet" onPress={tg} /></View>;
}

export function PageScreen({ path: start }: { path: string }) {
  const open = useOpen();
  const tg = useTelegram(start);
  const [path, setPath] = useState(start);
  const [page, setPage] = useState<PageOut | null>(last.get(start) ?? null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [q, setQ] = useState(''); const [find, setFind] = useState(false);
  const load = async () => {
    setBusy(true);
    const r = await pub.page(path);
    if (r.ok) {
      if (r.data.status === 'redirect' && r.data.redirect && r.data.redirect !== path) { if (/^https:/.test(r.data.redirect)) open(r.data.redirect); else setPath(r.data.redirect); return; }
      last.set(path, r.data); setPage(r.data); setError(null);
    } else setError(page ? `${r.error} Showing the last copy.` : r.error);
    setBusy(false);
  };
  useEffect(() => { Promise.resolve().then(load); beacon('page_view', path); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [path]);
  const rows = useMemo<Row[]>(() => {
    if (!page) return [];
    const shown = page.status === 'ok' ? filterBlocks(page.blocks, q) : [];
    return [...(page.trail.length ? [{ id: 'crumbs', kind: 'crumbs' as const, crumbs: page.trail }] : []), ...shown.map((block, i) => ({ id: `b${i}`, kind: 'block' as const, block, i })), { id: 'footer', kind: 'footer' as const }];
  }, [page, q]);
  if (!page) return busy ? <Screen><Skeleton lines={8} /></Screen> : <Screen><Note kind="bad">{error ?? 'Something went wrong.'}</Note><Button title="Try again" onPress={load} /></Screen>;
  const onAction = (id: string) => { if (id === 'bot') tg(); else if (id === 'search') open('/search'); else open('/contact'); };
  return (
    <PullActionsList data={rows} keyExtractor={(r: Row) => r.id} onRefresh={load} actions={ACTIONS} onAction={onAction} hasSearch onSearch={() => setFind(true)}
      contentContainerStyle={{ padding: space.l, gap: space.l }}
      header={<View style={{ padding: space.l, paddingBottom: 0, gap: space.m }}>{find ? <Field label="Find on this page" value={q} onChangeText={setQ} autoFocus returnKeyType="search" /> : null}{error ? <Note kind="bad">{error}</Note> : null}</View>}
      ListEmptyComponent={<Empty title="Nothing matches" body="Clear the search to see the whole page." />}
      renderItem={({ item }: { item: Row }) => item.kind === 'crumbs' ? <Crumbs trail={item.crumbs!} /> : item.kind === 'footer' ? (page.status === 'not_found' ? <><NotFoundView path={path} /><Footer path={path} /></> : <Footer path={path} />) : <Reveal i={item.i}><BlockView b={item.block!} path={path} /></Reveal>} />
  );
}
