import { Component, createContext, useCallback, useContext, useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import { BackHandler, StyleSheet, Text, View } from 'react-native';
import { NavigationContext, StackActions, createNavigationContainerRef, useNavigationState } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { report } from '@almash/kit/native-app/problem';
import { colors } from './theme';
import type { BarAt } from '@almash/kit/native-app/bar-map';
import { ScreenBar } from './bar';
import { pathOf } from './bar-map';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { PaneWidth, space, type, useLayout, useTheme } from './ui/theme';
import { Button, Empty, H2, HeaderTitle, InTabs, P, Screen } from './ui/ui';
import { titleOf } from './titles';

// Moving between screens, on the phone's own navigation (React Navigation with native stacks): swipe back on iPhone, the Back
// button and gesture on Android, a stack kept for every tab. Screens register by name in src/screens/<area>/index.ts and open
// each other with useNav().push('Name', params), so no screen imports another's file.
type Params = Record<string, unknown>;
type Nav = { push: (name: string, params?: Params) => void; /** another page in the place of this one */ swap: (name: string, params?: Params) => void; pop: () => void; reset: () => void; title: (t: string) => void };
const none: Nav = { push: () => {}, swap: () => {}, pop: () => {}, reset: () => {}, title: () => {} };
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
export const Over = ({ children }: { children: ReactNode }) => <SafeAreaProvider><Halves>{children}</Halves></SafeAreaProvider>;   // the app's own is behind it and no longer hears that the phone was turned
function Halves({ children }: { children: ReactNode }) {
  const { half, room, nav } = useLayout();
  const { c } = useTheme();
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg }}>
      <View style={{ display: half ? 'flex' : 'none', flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, gap: space.s }}><Wordmark size={34} /><Text style={{ color: c.text2, fontSize: type.body, textAlign: 'center' }}>Your card, your top-ups and support in one place.</Text></View>
      <View style={{ flex: 1 }}><Sides alone left={!half} width={half ? (room + nav) / 2 : undefined}>{children}</Sides></View>
    </View>
  );
}

/** Gives a screen its bar, its title and its useNav(). `own`: a page in the right half, which has its own small stack. */
function Host({ at, title: first, children, into, own, over = false }: { at: BarAt; title: string; /** it stands on another page of its stack */ over?: boolean; children: ReactNode; into?: ((name: string, params: Params) => void) | null; own?: Pick<Nav, 'swap' | 'pop' | 'reset' | 'title'> & { deep: boolean } }) {
  const n = useContext(NavigationContext);
  const [t, setT] = useState(first);
  const nav = useMemo<Nav>(() => ({
    push: (name, params = {}) => { if (into) into(name, params); else n?.dispatch(StackActions.push('Page', { name, p: params })); },
    swap: own?.swap ?? ((name, params = {}) => { n?.dispatch(StackActions.replace('Page', { name, p: params })); }),
    pop: own?.pop ?? (() => { if (n?.canGoBack()) n.goBack(); }),
    reset: own?.reset ?? (() => { n?.dispatch(StackActions.popToTop()); }),
    title: (x) => { setT(x); own?.title(x); }
  }), [n, into, own]);
  const deep = own ? own.deep : over;
  return <Ctx.Provider value={nav}><HeaderTitle.Provider value={t}><ScreenBar at={at} title={t} back={nav.pop} deep={deep} push={nav.push}><Boundary onBack={deep ? nav.pop : undefined}>{children}</Boundary></ScreenBar></HeaderTitle.Provider></Ctx.Provider>;
}
export function ScreenByName({ name, params }: { name: string; params: Params }) {
  const S = registry[name];
  return S ? <S {...params} /> : <Screen><Empty title="That page is not in the app yet" body="Update PiggyBank to open it." /></Screen>;
}

const Stack = createNativeStackNavigator<any>();
/** The bar of the sign-ins, which stand over the whole app. Every other screen has the bar of bar.tsx. */
export const barLook = { headerStyle: { backgroundColor: colors.bg }, headerTintColor: colors.ink, headerTitleStyle: { color: colors.text, fontWeight: '700' as const }, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' as const, contentStyle: { backgroundColor: colors.bg } };
function PageRoute({ route }: { route: { key: string; params: { name: string; p?: Params } } }) {
  // asked as a state, not once: while a page opens, its stack does not know it yet, and the page would stay with no way back
  const over = useNavigationState((s) => s.routes[0]?.key !== route.key);
  return <Sides><Host over={over} at={{ path: pathOf(route.params.name) }} title={titleOf(route.params.name)}><ScreenByName name={route.params.name} params={route.params.p ?? {}} /></Host></Sides>;
}

/** What a tab shows in its right half before anything is chosen: a line of words, or a page of its own. */
export type Beside = string | { name: string; params?: Params; title?: string };
type Open = { id: number; name: string; p: Params; title: string };
type Panes = { place: string; root: ComponentType<any>; title: string; beside?: Beside; open: Open[]; set: (f: (o: Open[]) => Open[]) => void };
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
export function TabStack({ place, root, title, beside }: { /** its name: portal and tab. Two portals can both have a "More", and each keeps its own pages. */ place: string; root: ComponentType<any>; title: string; beside?: Beside }) {
  const tab = useContext(NavigationContext);
  const [open, set] = useState<Open[]>([]);
  useEffect(() => {
    const take = () => { if (!ask || ask.tab !== place) return; const { name, p } = ask; ask = null; if (!name) { set((o) => (o.length ? [] : o)); return; } set((o) => (o.length === 1 && same(o[0], name, p) ? o : [opened(name, p)])); };
    take(); askers.add(take);
    return () => { askers.delete(take); };
  }, [place]);
  // the open tab tapped again goes back to its first screen, as a stack does
  useEffect(() => tab?.addListener('tabPress' as never, (() => { if (tab.isFocused()) set((o) => (o.length ? [] : o)); }) as never), [tab]);
  const panes = useMemo<Panes>(() => ({ place, root, title, beside, open, set }), [place, root, title, beside, open]);
  return (
    <InTabs.Provider value>
      <PanesCtx.Provider value={panes}>
        <Stack.Navigator screenOptions={{ headerShown: false, contentStyle: barLook.contentStyle }}>
          <Stack.Screen name="Root" component={RootRoute} />
          <Stack.Screen name="Page" component={PageRoute as never} getId={({ params }: any) => `${params?.name}:${JSON.stringify(params?.p ?? {})}`} />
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
  const { place, root: Root, title, beside, open, set } = useContext(PanesCtx)!;
  const { two, room, list, side, edges } = useLayout();
  const { c } = useTheme();
  const n = useContext(NavigationContext);
  const into = useCallback((name: string, p: Params) => set((o) => (same(o[0], name, p) ? o.slice(0, 1) : [opened(name, p)])), [set]);
  useEffect(() => {
    if (!open.length) return;
    const s = BackHandler.addEventListener('hardwareBackPress', () => { if (!n?.isFocused()) return false; set((o) => o.slice(0, -1)); return true; });
    return () => s.remove();
  }, [open.length, n, set]);
  // The page a tab shows by itself becomes a chosen one after the first touch, so a fold keeps it in front. After, not at: its bar
  // changes with it, and a bar that changes under a finger swallows the tap.
  const page = typeof beside === 'object' ? beside : null;
  const [idle] = useState(() => { if (!page) return null; const o = opened(page.name, page.params ?? {}); return page.title ? { ...o, title: page.title } : o; });
  const [seen, setSeen] = useState(false);
  useEffect(() => { if (two && page) setSeen(true); }, [two, page]);
  const chosen = open.length > 0, half = two && (chosen || !!beside), covered = !two && chosen;
  const keep = () => { if (!chosen && idle) setTimeout(() => set((o) => (o.length ? o : [idle])), 400); };
  const pages = chosen ? open : idle && (two || seen) ? [idle] : [];
  return (
    <View style={{ flex: 1, flexDirection: 'row', backgroundColor: colors.bg }}>
      <View {...(covered ? under : null)} style={half ? { width: list, borderRightWidth: 1, borderColor: c.line } : { width: '100%' }}>
        <Sides right={!half} width={half ? list : undefined}><Host at={{ tab: place }} title={title} into={two ? into : null}><Root /></Host></Sides>
      </View>
      {/* a width, not flex: a part that gains flex when the phone opens can keep its folded width */}
      <View style={half ? { width: side } : chosen ? StyleSheet.absoluteFill : { display: 'none' }} onTouchEnd={keep} onTouchCancel={keep}>
        {half && !pages.length ? <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl, paddingRight: space.xl + edges.right }}><Text style={{ color: c.text2, fontSize: type.body, textAlign: 'center' }}>{String(beside)}</Text></View> : null}
        {pages.map((o, i) => <View key={o.id} {...(i < pages.length - 1 ? under : null)} style={StyleSheet.absoluteFill}><Side o={o} deep={chosen} width={half ? room - list : undefined} /></View>)}
      </View>
    </View>
  );
}
/** One page of the right half, under a bar of its own: Back closes it. The one a tab shows by itself has no way back. */
function Side({ o, deep, width }: { o: Open; deep: boolean; width?: number }) {
  const { set } = useContext(PanesCtx)!;
  const { id } = o;
  const into = useCallback((name: string, p: Params) => set((all) => { const at = all.length ? all : [o]; return same(at[at.length - 1], name, p) ? at : [...at, opened(name, p)]; }), [set, o]);
  const own = useMemo(() => ({ deep, swap: (name: string, p: Params = {}) => set((all) => [...all.slice(0, -1), opened(name, p)]), pop: () => set((all) => all.slice(0, -1)), reset: () => set(() => []), title: (t: string) => set((all) => (all.some((x) => x.id === id && x.title !== t) ? all.map((x) => (x.id === id ? { ...x, title: t } : x)) : all)) }), [set, id, deep]);
  return (
    <Sides left={width === undefined} width={width}>
      <Host at={{ path: pathOf(o.name) }} title={o.title} into={into} own={own}><Aside.Provider value><ScreenByName name={o.name} params={o.p} /></Aside.Provider></Host>
    </Sides>
  );
}
