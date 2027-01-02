import { useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Text, View } from 'react-native';
import { barAct, PullActionsList } from '../../ui/PullActions';
import { useBarActs } from '@almash/kit/native-app/bar';
import type { PullAction } from '@almash/kit/native-app/pull-actions';
import { Button, Empty, Field, Note, Pressy, Reveal, Screen, Skeleton } from '../../ui/ui';
import { space, type, useLayout, useTheme } from '../../ui/theme';
import { filterBlocks, playable, type Block, type Crumb, type PageOut } from '../../blocks';
import { LinkChips } from './Board';
import { BlockView } from './BlockRenderer';
import { ConsentCard } from './Chrome';
import { Footer } from './Footer';
import { showGame } from '../../flags';
import { Aside, useNav } from '../../nav';
import { savedAt } from '../../account';
import { sitePath } from '../../links';
import { useSavedReload } from '@almash/kit/native-app/saved-files';
import { onBackOnline, useAskAgain } from '../../online';
import { beacon, pub, useConsent, useOpen, useTelegram } from './store';

// One screen for every public page. The server answers GET /page<path> with blocks; this loads them (skeleton, error, a
// last copy when offline), lets a pull-down refresh, search the page or open the tray, and ends with the site footer.
const last = new Map<string, PageOut>();
const ACTIONS: PullAction[] = [{ id: 'bot', label: 'Open the bot' }, { id: 'search', label: 'Search the site' }, { id: 'contact', label: 'Contact' }];
type Row = { id: string; kind: 'crumbs' | 'block' | 'footer'; crumbs?: Crumb[]; block?: Block; acts?: Block[]; i?: number };

function Crumbs({ trail }: { trail: Crumb[] }) {
  const { c } = useTheme();
  const open = useOpen();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.xs }}>
      {trail.map((t, i) => <View key={i} style={{ flexDirection: 'row', alignItems: 'center', gap: space.xs, maxWidth: '100%' }}>
        {t.path ? <Pressy role="link" label={t.label} onPress={() => open(t.path!)} style={{ minWidth: 44 }}><Text style={{ paddingVertical: space.xs, color: c.ink, fontSize: type.small }}>{t.label}</Text></Pressy> : <Text style={{ flexShrink: 1, color: c.text2, fontSize: type.small, lineHeight: 18 }}>{t.label}</Text>}
        {i < trail.length - 1 ? <Text accessibilityElementsHidden style={{ color: c.text2, fontSize: type.small }}>/</Text> : null}</View>)}
    </View>
  );
}

const START_FROM = [['Fees', '/fees'], ['Tiers', '/tiers'], ['Coins and networks', '/crypto'], ['Questions', '/faq'], ['Guides', '/guides'], ['Contact', '/contact']].map(([label, path]) => ({ label: label!, path: path! }));
function NotFoundView({ path }: { path: string }) {
  const open = useOpen();
  const tg = useTelegram(path);
  return <View style={{ gap: space.m }}><Empty title="That page is not here" body="The address may be old or mistyped. Search for it, or start from one of these." /><LinkChips items={START_FROM} /><Button title="Search the site" onPress={() => open('/search')} /><Button title="Open the bot" kind="quiet" onPress={tg} /></View>;
}

export function PageScreen({ path: start }: { path: string }) {
  const open = useOpen();
  const tg = useTelegram(start);
  const nav = useNav();
  const [path, setPath] = useState(start);
  const [page, setPage] = useState<PageOut | null>(last.get(start) ?? null);
  const asked = useConsent();
  const aside = useContext(Aside), { two } = useLayout();
  const turn = useRef(0), had = useRef(!!page);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [fails, setFails] = useState(0);
  const [copy, setCopy] = useState<number | null>(null);
  const [q, setQ] = useState(''); const [find, setFind] = useState(false);
  const load = useCallback(async () => {
    const mine = ++turn.current;
    setBusy(true);
    const r = await pub.page(path);
    if (mine !== turn.current) return;   // a newer question was asked, or the screen is gone
    setBusy(false); const lost = !r.ok && r.code === 'offline'; setFails((n) => (lost ? n + 1 : 0));
    if (r.ok && r.data?.status) {
      const to = r.data.status === 'redirect' ? r.data.redirect : undefined;
      if (to && to !== path) { if (sitePath(to) === null) open(to); else { setCopy(null); setPath(sitePath(to)!); } return; }
      had.current = true; last.set(path, r.data); setPage(r.data); setCopy(r.savedAt ?? null); setError(null);
    } else { const e = r.ok ? 'Something went wrong. Try again.' : r.error; setError(had.current ? `${e} Showing the last copy.` : e); }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
  useEffect(() => { void Promise.resolve().then(load); if (!path.startsWith('/call/')) void beacon('page_view', path); return () => { turn.current++; }; }, [load, path]);
  useEffect(() => onBackOnline(() => { void load(); }), [load]);
  useAskAgain(fails, load);
  useSavedReload(copy !== null, load);
  // the cookie question stands once: in two halves the left one asks it
  const ask = asked === null && !(aside && two);
  // the bar at the top says the page's short name: the last word of the trail
  const name = page?.status === 'not_found' ? 'Page not found' : page?.trail.length ? page.trail[page.trail.length - 1]!.label : '';
  useEffect(() => { if (name) nav.title(name); }, [name, nav]);
  const rows = useMemo<Row[]>(() => {
    if (!page) return [];
    const all = page.status === 'ok' ? filterBlocks(playable(path, page.blocks, showGame), q) : [];
    // the hero draws its own buttons, above the sample chat, as on the site
    let n = 1; if (all[0]?.t === 'hero') while (all[n]?.t === 'cta') n++;
    const acts = all[0]?.t === 'hero' ? all.slice(1, n) : [], shown = acts.length ? [all[0]!, ...all.slice(n)] : all;
    return [...(page.trail.length ? [{ id: 'crumbs', kind: 'crumbs' as const, crumbs: page.trail }] : []), ...shown.map((block, i) => ({ id: `b${i}`, kind: 'block' as const, block, acts: i === 0 ? acts : undefined, i })), { id: 'footer', kind: 'footer' as const }];
  }, [page, q]);
  const onAction = (id: string) => { if (id === 'bot') tg(); else if (id === 'search') open('/search'); else open('/contact'); };
  useBarActs([{ key: 'page', item: { label: 'Find on this page', icon: 'search', sf: 'doc.text.magnifyingglass', onPress: () => setFind(true) } }, ...ACTIONS.filter((a) => a.id !== 'search').map((a) => barAct(a, () => onAction(a.id)))]);
  if (!page) return busy ? <Screen><Skeleton lines={8} /></Screen> : <Screen><Note kind="bad">{error ?? 'Something went wrong.'}</Note><Button title="Try again" onPress={load} /></Screen>;
  return (
    <PullActionsList data={rows} keyExtractor={(r: Row) => r.id} onRefresh={load} actions={ACTIONS} onAction={onAction} hasSearch onSearch={() => setFind(true)}
      contentContainerStyle={{ padding: space.l, gap: space.l }}
      bar={false}
      header={!ask && !find && !error && !copy ? null : <View style={{ gap: space.m, paddingBottom: rows.length ? 0 : space.m }}>{copy ? <Note kind="warn">{`Weak or no signal. This page is from ${savedAt(new Date(copy).toISOString())}.`}</Note> : null}{ask ? <ConsentCard /> : null}{find ? <Field label="Find on this page" value={q} onChangeText={setQ} autoFocus autoCapitalize="none" returnKeyType="search" /> : null}{error ? <><Note kind="bad">{error}</Note><Button title="Try again" kind="quiet" busy={busy} onPress={load} /></> : null}</View>}
      ListEmptyComponent={<Empty title="Nothing matches" body="Clear the search to see the whole page." />}
      renderItem={({ item }: { item: Row }) => item.kind === 'crumbs' ? <Crumbs trail={item.crumbs!} /> : item.kind === 'footer' ? (page.status === 'not_found' ? <><NotFoundView path={path} /><Footer path={path} bot={false} /></> : <Footer path={path} bot={!page.blocks.some((b) => b.t === 'cta' && b.kind === 'telegram')} />) : <Reveal i={item.i}><BlockView b={item.block!} acts={item.acts} path={path} /></Reveal>} />
  );
}
