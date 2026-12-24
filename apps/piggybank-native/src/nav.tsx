import { Component, createContext, useCallback, useContext, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import { Text, View } from 'react-native';
import { NavigationContext, StackActions, createNavigationContainerRef } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { colors } from './theme';
import { space, type, useLayout, useTheme } from './ui/theme';
import { Button, Empty, H2, HeaderTitle, InTabs, P, Screen } from './ui/ui';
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
  render() {
    if (!this.state.bad) return this.props.children;
    return <Screen><H2>This page did not open</H2><P quiet>Your card and your money are not affected. Try the page again, or write to support.</P><Button title="Try again" onPress={() => this.setState({ bad: false })} />{this.props.onBack ? <Button title="Back" kind="quiet" onPress={this.props.onBack} /> : null}</Screen>;
  }
}

/** Gives a screen its title and its useNav(), wired to the native stack it is in. */
function Host({ title: first, children, into }: { title: string; children: ReactNode; into?: (name: string, params: Params) => void }) {
  const n = useContext(NavigationContext);
  const [t, setT] = useState(first);
  const nav = useMemo<Nav>(() => ({
    push: (name, params = {}) => { if (into) into(name, params); else n?.dispatch(StackActions.push('Page', { name, p: params })); },
    pop: () => { if (n?.canGoBack()) n.goBack(); },
    reset: () => { n?.dispatch(StackActions.popToTop()); },
    title: (x) => { setT(x); n?.setOptions({ title: x } as never); }
  }), [n, into]);
  return <Ctx.Provider value={nav}><HeaderTitle.Provider value={t}><Boundary onBack={n?.canGoBack() ? nav.pop : undefined}>{children}</Boundary></HeaderTitle.Provider></Ctx.Provider>;
}
export function ScreenByName({ name, params }: { name: string; params: Params }) {
  const S = registry[name];
  return S ? <S {...params} /> : <Screen><Empty title="That page is not in the app yet" body="Update PiggyBank to open it." /></Screen>;
}

const Stack = createNativeStackNavigator<any>();
export const barLook = { headerStyle: { backgroundColor: colors.bg }, headerTintColor: colors.ink, headerTitleStyle: { color: colors.text, fontWeight: '700' as const }, headerShadowVisible: false, headerBackButtonDisplayMode: 'minimal' as const, contentStyle: { backgroundColor: colors.bg } };
const PageRoute = ({ route }: { route: { params: { name: string; p?: Params } } }) => <Host title={titleOf(route.params.name)}><ScreenByName name={route.params.name} params={route.params.p ?? {}} /></Host>;

/** A tab: its own native stack over its first screen. `split`: on a wide screen a row opens beside the list. */
export function TabStack({ root: Root, title, mark, right, split }: { root: ComponentType<any>; title: string; mark?: boolean; right?: () => ReactNode; split?: string }) {
  const { two } = useLayout();
  const RootRoute = useCallback(() => (split && two ? <Split root={Root} title={title} hint={split} /> : <Host title={title}><Root /></Host>), [Root, title, split, two]);
  return (
    <InTabs.Provider value>
      <Stack.Navigator screenOptions={barLook}>
        <Stack.Screen name="Root" component={RootRoute} options={{ title, ...(mark ? { headerTitle: () => <Wordmark /> } : {}), ...(right ? { headerRight: right } : {}) }} />
        <Stack.Screen name="Page" component={PageRoute as never} getId={({ params }: any) => `${params?.name}:${JSON.stringify(params?.p ?? {})}`} options={({ route }: any) => ({ title: titleOf(route.params?.name) })} />
      </Stack.Navigator>
    </InTabs.Provider>
  );
}
export function Wordmark({ size = 20 }: { size?: number }) { const { c } = useTheme(); return <Text accessibilityRole="header" accessibilityLabel="PiggyBank" allowFontScaling={false} style={{ color: c.text, fontSize: size, fontWeight: '800' }}><Text style={{ color: c.ink }}>Piggy</Text>Bank</Text>; }

function Split({ root: Root, title, hint }: { root: ComponentType<any>; title: string; hint: string }) {
  const { c } = useTheme();
  const [open, setOpen] = useState<{ name: string; p: Params } | null>(null);
  const into = useCallback((name: string, p: Params) => setOpen({ name, p }), []);
  return (
    <View style={{ flex: 1, flexDirection: 'row' }}>
      <View style={{ width: 400, borderRightWidth: 1, borderColor: c.line }}><Host title={title} into={into}><Root /></Host></View>
      <View style={{ flex: 1 }}>
        {open ? <Host key={`${open.name}${JSON.stringify(open.p)}`} title=""><ScreenByName name={open.name} params={open.p} /></Host>
          : <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', padding: space.xl }}><Text style={{ color: c.text2, fontSize: type.body, textAlign: 'center' }}>{hint}</Text></View>}
      </View>
    </View>
  );
}
