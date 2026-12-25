import { Component, createContext, useCallback, useContext, useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import { NavigationContext, StackActions, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { report } from '@almash/kit/native-app/problem';
import { colors } from './theme';
import { HIT, PaneWidth, space, type, useLayout, useTheme } from './ui/theme';
import { Button, Empty, H2, HeaderTitle, InTabs, P, Pressy, Screen } from './ui/ui';
import { Icon } from './icons';
import { titleOf } from './titles';

// Moving between screens, on the phone's own navigation (React Navigation with native stacks): swipe back on iPhone, the Back
// button and gesture on Android, a stack kept for every tab. Screens register by name in src/screens/<area>/index.ts and open
// each other with useNav().push('Name', params), so no screen imports another's file.
type Params = Record<string, unknown>;
type Nav = { push: (name: string, params?: Params) => void; pop: () => void; reset: () => void; title: (t: string) => void };
const none: Nav = { push: () => {}, pop: () => {}, reset: () => {}, title: () => {} };
const Ctx = createContext<Nav>(none);
export const useNav = () => useContext(Ctx);
export type ScreenMap = Record<string, ComponentType<any>>;
let registry: ScreenMap = {};
export const registerScreens = (m: ScreenMap) => { registry = { ...registry, ...m }; };
export const screenNames = (): string[] => Object.keys(registry);
export const navRef = createNavigationContainerRef<any>();

/** A screen that throws shows this in its place; the tabs and every other screen keep working. */
export class Boundary extends Component<{ children: ReactNode; onBack?: () => void }, { bad: boolean }> {
  state = { bad: false };
  static getDerivedStateFromError() { return { bad: true }; }
  componentDidCatch(e: unknown) { report(e, 'page'); }
  render() {
    if (!this.state.bad) return this.props.children;
    return <Screen><H2>This page did not open</H2><P quiet>Your card and your money are not affected. Try the page again, or write to support.</P><Button title="Try again" onPress={() => this.setState({ bad: false })} />{this.props.onBack ? <Button title="Back" kind="quiet" onPress={this.props.onBack} /> : null}</Screen>;
  }
}

/** Keeps a page off the edges the phone needs for itself. Tabs at the left already keep the left one; a page over the whole app is `alone`. */
function Sides({ left = true, right = true, alone = false, width, children }: { left?: boolean; alone?: boolean; right?: boolean; width?: number; children: ReactNode }) {
  const { edges, tabs } = useLayout();
  return <PaneWidth.Provider value={width ?? null}><View style={{ flex: 1, paddingLeft: left && (alone || tabs === 'bar') ? edges.left : 0, paddingRight: right ? edges.right : 0, backgroundColor: colors.bg }}>{children}</View></PaneWidth.Provider>;
}

/** A screen that stands over the whole app (the sign-ins). Where the middle may be a fold it is in the right half, with the name of the app beside it. */
export function Over({ children }: { children: ReactNode }) {
  const { half, room, nav } = useLayout();
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg }}>
      <View style={{ display: half ? 'flex' : 'none', flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.s }}><Wordmark size={34} /><Text style={{ color: c.text2, fontSize: type.body, textAlign: 'center' }}>Your card, your top-ups and support in one place.</Text></View>
      <View style={{ flex: 1 }}><Sides alone left={!half} width={half ? (room + nav) / 2 : undefined}>{children}</Sides></View>
    </View>
  );
}

/** Gives a screen its title and its useNav(). `own`: a page in the right half, which has its own small stack. */
function Host({ title: first, children, into, own }: { title: string; children: ReactNode; into?: ((name: string, params: Params) => void) | null; own?: Pick<Nav, 'pop' | 'reset' | 'title'> & { deep: boolean } }) {
  const n = useContext(NavigationContext);
  const [t, setT] = useState(first);
  const nav = useMemo<Nav>(() => ({
    push: (name, params = {}) => { if (into) into(name, params); else n?.dispatch(StackActions.push('Page', { name, p: params })); },
    pop: own?.pop ?? (() => { if (n?.canGoBack()) n.goBack(); }),
    reset: own?.reset ?? (() => { n?.dispatch(StackActions.popToTop()); }),
    title: (x) => { setT(x); if (own) own.title(x); else n?.setOptions({ title: x } as never); }
  }), [n, into, own]);
  return <Ctx.Provider value={nav}><HeaderTitle.Provider value={t}><Boundary onBack={(own ? own.deep : n?.canGoBack()) ? nav.pop : undefined}>{children}</Boundary></HeaderTitle.Provider></Ctx.Provider>;
}
export function ScreenByName({ name, params }: { name: string; params: Params }) {
  const S = registry[name];
  return S ? <S {...params} /> : <Screen><Empty title="That page is not in the app yet" body="Update PiggyBank to open it." /></Screen>;
}

const Stack = createNativeStackNavigator<any>();
export const barLook = { headerStyle: { backgroundColor: colors.bg }, headerTintColor: colors.ink, headerTitleStyle: { color: colors.text, fontWeight: '700' as const }, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' as const, contentStyle: { backgroundColor: colors.bg } };
const PageRoute = ({ route }: { route: { params: { name: string; p?: Params } } }) => <Sides><Host title={titleOf(route.params.name)}><ScreenByName name={route.params.name} params={route.params.p ?? {}} /></Host></Sides>;

/** What a tab shows in its right half before anything is chosen: a line of words, or a page of its own. */
export type Beside = string | { name: string; params?: Params; title?: string };
type Open = { id: number; name: string; p: Params; title: string };
type Panes = { root: ComponentType<any>; title: string; beside?: Beside; open: Open[]; set: (f: (o: Open[]) => Open[]) => void };
/** True in the right half of a tab. */
export const Aside = createContext(false);
const PanesCtx = createContext<Panes | null>(null);
let ids = 0;
const opened = (name: string, p: Params): Open => ({ id: ++ids, name, p, title: titleOf(name) });
const same = (a: Open | undefined, name: string, p: Params) => !!a && a.name === name && JSON.stringify(a.p) === JSON.stringify(p);

/** A page asked for from outside (a link, an alert): it opens beside the list where there are two halves, else on top. A link to a tab itself (no name) closes what was open in it. */
type Ask = { tab: string; name?: string; p: Params };
let ask: Ask | null = null;
const askers = new Set<() => void>();
export function openIn(tab: string, name: string | undefined, p: Params, two: boolean): void {
  if (name && !two) { navRef.navigate('Main', { screen: tab, params: { screen: 'Page', params: { name, p }, initial: false } }); return; }
  ask = { tab, name, p };
  navRef.navigate('Main', { screen: tab, params: { screen: 'Root', pop: true } });
  askers.forEach((f) => f());
}

/** A tab: its own native stack over its first screen. On a wide window a row opens in the right half, beside the list. */
export function TabStack({ id, root, title, mark, right, beside }: { id?: string; root: ComponentType<any>; title: string; mark?: boolean; right?: () => ReactNode; beside?: Beside }) {
  const { two } = useLayout();
  const tab = useContext(NavigationContext);
  const [open, set] = useState<Open[]>([]);
  useEffect(() => {
    const take = () => { if (!ask || ask.tab !== id) return; const { name, p } = ask; ask = null; if (!name) { set((o) => (o.length ? [] : o)); return; } set((o) => (o.length === 1 && same(o[0], name, p) ? o : [opened(name, p)])); };
    take(); askers.add(take);
    return () => { askers.delete(take); };
  }, [id]);
  // the open tab tapped again goes back to its first screen, as a stack does
  useEffect(() => tab?.addListener('tabPress' as never, (() => { if (tab.isFocused()) set((o) => (o.length ? [] : o)); }) as never), [tab]);
  const panes = useMemo<Panes>(() => ({ root, title, beside, open, set }), [root, title, beside, open]);
  // folded with a page in the right half: that page fills the window and the bar is its own, with a way back to the list
  const over = !two && open.length > 0;
  const back = useCallback(() => <Pressy label="Back" onPress={() => set((o) => o.slice(0, -1))}><View style={{ width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' }}><Icon name="back" size={24} color={colors.ink} /></View></Pressy>, []);
  const bar = over ? { title: open[open.length - 1]!.title, headerLeft: back } : { title, ...(mark ? { headerTitle: () => <Wordmark /> } : {}), ...(right ? { headerRight: right } : {}) };
  return (
    <InTabs.Provider value>
      <PanesCtx.Provider value={panes}>
        <Stack.Navigator screenOptions={barLook}>
          <Stack.Screen name="Root" component={RootRoute} options={bar} />
          <Stack.Screen name="Page" component={PageRoute as never} getId={({ params }: any) => `${params?.name}:${JSON.stringify(params?.p ?? {})}`} options={({ route }: any) => ({ title: titleOf(route.params?.name) })} />
        </Stack.Navigator>
      </PanesCtx.Provider>
    </InTabs.Provider>
  );
}
export function Wordmark({ size = 20 }: { size?: number }) { const { c } = useTheme(); return <Text accessibilityRole="header" accessibilityLabel="PiggyBank" allowFontScaling={false} style={{ color: c.text, fontSize: size, fontWeight: '800' }}><Text style={{ color: c.ink }}>Piggy</Text>Bank</Text>; }

// The first screen of a tab and what is open beside it. The tree is the same in every window size, so folding, opening or
// turning the phone changes only sizes: no page is made again, and nothing typed or scrolled is lost.
const under = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants', 'aria-hidden': true, pointerEvents: 'none' } as const;
function RootRoute() {
  const { root: Root, title, beside, open, set } = useContext(PanesCtx)!;
  const { two, room, list, edges } = useLayout();
  const { c } = useTheme();
  const n = useContext(NavigationContext);
  const into = useCallback((name: string, p: Params) => set((o) => (same(o[0], name, p) ? o.slice(0, 1) : [opened(name, p)])), [set]);
  useEffect(() => {
    if (!open.length) return;
    const s = BackHandler.addEventListener('hardwareBackPress', () => { if (!n?.isFocused()) return false; set((o) => o.slice(0, -1)); return true; });
    return () => s.remove();
  }, [open.length, n, set]);
  // the page a tab shows by itself becomes a chosen one at the first touch, so a fold keeps it in front
  const page = typeof beside === 'object' ? beside : null;
  const [idle] = useState(() => { if (!page) return null; const o = opened(page.name, page.params ?? {}); return page.title ? { ...o, title: page.title } : o; });
  const [seen, setSeen] = useState(false);
  useEffect(() => { if (two && page) setSeen(true); }, [two, page]);
  const chosen = open.length > 0, half = two && (chosen || !!beside), covered = !two && chosen;
  const pages = chosen ? open : idle && (two || seen) ? [idle] : [];
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg }}>
      <View {...(covered ? under : null)} style={half ? { width: list, borderRightWidth: 1, borderColor: c.line } : { width: '100%' }}>
        <Sides right={!half} width={half ? list : undefined}><Host title={title} into={two ? into : null}><Root /></Host></Sides>
      </View>
      <View style={half ? { flex: 1 } : chosen ? StyleSheet.absoluteFill : { display: 'none' }} onStartShouldSetResponderCapture={() => { if (!chosen && idle) set(() => [idle]); return false; }}>
        {half && !pages.length ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, paddingRight: space.xl + edges.right }}><Text style={{ color: c.text2, fontSize: type.body, textAlign: 'center' }}>{String(beside)}</Text></View> : null}
        {pages.map((o, i) => <View key={o.id} {...(i < pages.length - 1 ? under : null)} style={StyleSheet.absoluteFill}><Side o={o} way={i > 0 ? 'back' : chosen ? 'close' : null} width={half ? room - list : undefined} /></View>)}
      </View>
    </View>
  );
}
/** One page of the right half: its name with Back or Close (in the bar at the top when it fills the window), and the page. */
function Side({ o, way, width }: { o: Open; way: 'back' | 'close' | null; width?: number }) {
  const { set } = useContext(PanesCtx)!;
  const { c } = useTheme();
  const { id } = o;
  const into = useCallback((name: string, p: Params) => set((all) => (same(all[all.length - 1], name, p) ? all : [...all, opened(name, p)])), [set]);
  const own = useMemo(() => ({ deep: true, pop: () => set((all) => all.slice(0, -1)), reset: () => set(() => []), title: (t: string) => set((all) => (all.some((x) => x.id === id && x.title !== t) ? all.map((x) => (x.id === id ? { ...x, title: t } : x)) : all)) }), [set, id]);
  return (
    <Sides left={width === undefined} width={width}>
      <View style={{ display: width === undefined ? 'none' : 'flex', flexDirection: 'row', alignItems: 'center', gap: space.xs, paddingHorizontal: space.xs, borderBottomWidth: StyleSheet.hairlineWidth, borderColor: c.line }}>
        {way ? <Pressy label={way === 'back' ? 'Back' : 'Close this page'} onPress={own.pop}><View style={{ width: HIT, height: HIT, alignItems: 'center', justifyContent: 'center' }}><Icon name={way} size={20} color={c.ink} /></View></Pressy> : null}
        <Text accessibilityRole="header" style={{ flex: 1, color: c.text, fontSize: type.h3, fontWeight: '700', paddingVertical: 11, paddingRight: space.m, paddingLeft: way ? 0 : space.m }}>{o.title}</Text>
      </View>
      <View style={{ flex: 1 }}><Host title={o.title} into={into} own={own}><Aside.Provider value><ScreenByName name={o.name} params={o.p} /></Aside.Provider></Host></View>
    </Sides>
  );
}
