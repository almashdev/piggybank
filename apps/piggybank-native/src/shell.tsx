import { useCallback, useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import { ScrollView, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createBottomTabNavigator, type BottomTabBarProps } from '@react-navigation/bottom-tabs';
import { Icon, type IconName } from './icons';
import { TabStack, Wordmark, navRef, openIn, type Beside } from './nav';
import { ButtonsCtx, type Buttons } from './bar';
import { sideOf } from './bar-map';
import { useAuth } from './auth';
import { useBadges } from './badges';
import { mayOpen } from './growthRole';
import { Chat } from './screens/public/Chrome';
import { useShell } from './screens/public/store';
import { colors } from './theme';
import { FIXED_TEXT, HIT, space, useLayout, useTheme } from './ui/theme';
import { RAIL, SIDE } from './ui/frame';
import { Count, Pressy } from './ui/ui';

// The frame of the app: one portal at a time (Explore, My card, Team, Admin, Investor), each with its own tabs. A narrow
// window gets a tab bar with icons and badges, an open folding phone or a tablet a column of the same icons, and a very wide
// window a side bar with names (src/ui/frame.ts). Every tab stays mounted and keeps its place, also when the window changes.
export type TabDef = { id: string; label: string; icon: IconName; root: ComponentType<any>; title?: string; beside?: Beside };
export type PortalDef = { id: string; label: string; tabs: TabDef[]; wrap?: ComponentType<{ children: ReactNode }> };
export type Target = { portal: string; tab: string; name?: string; params?: Record<string, unknown>; n: number };

const LEFT = { position: 'absolute', left: 0, top: 0, bottom: 0 } as const;
const Tabs = createBottomTabNavigator<any>();
type Switch = { portals: PortalDef[]; portal: PortalDef; choose: (id: string) => void };

/** What the buttons of the bar at the top do, for the person who is signed in (bar-map.ts says where each one stands). One that this
 *  person does not have is null. The change of portal is there for who has more than one, unless the side bar lists them. */
function useButtons(sw: Switch, side: boolean): { buttons: Buttons; chat: ReactNode } {
  const { staff, customer, askSignIn } = useAuth();
  const site = useShell(), alerts = useBadges()['team.today'] ?? 0;
  const [chat, setChat] = useState(false);
  const chatOn = !!site?.chat_on;
  const buttons = useCallback<Buttons>((at, push): ReturnType<Buttons> => {
    const s = sideOf(at), { portals, portal, choose } = sw;
    const ports = side || portals.length < 2 ? null : { label: `${portal.label}. Change portal`, icon: 'swap' as const, sf: 'arrow.left.arrow.right', items: portals.map((p) => ({ label: p.label, on: p.id === portal.id, onPress: () => choose(p.id) })) };
    const team = (screen: string, item: { label: string; icon: 'tasks' | 'bell' | 'search' | 'help' | 'pencil'; sf: string; badge?: number }, p?: Record<string, unknown>) => (staff && mayOpen(staff.role, screen) ? { ...item, onPress: () => push(screen, p) } : null);
    if (s === 'team') return { portals: ports,
      todo: team('StaffTodos', { label: 'To do', icon: 'tasks', sf: 'checklist' }),
      alerts: team('StaffAlerts', { label: 'Alerts', icon: 'bell', sf: 'bell', badge: alerts || undefined }),
      search: team('StaffSearch', { label: 'Find anything', icon: 'search', sf: 'magnifyingglass' }),
      help: team('StaffGuide', { label: 'Guide', icon: 'help', sf: 'questionmark.circle' }),
      bug: team('StaffBug', { label: 'Report a bug', icon: 'pencil', sf: 'ladybug' }, { page: 'tab' in at ? `/${at.tab.replace(':', '/')}` : at.path }) };
    if (s === 'card') return { portals: ports, help: { label: 'Support', icon: 'help', sf: 'questionmark.circle', onPress: () => push('Support') } };
    if (s === 'site') return { portals: ports,
      signin: customer ? null : { label: 'Sign in', onPress: () => askSignIn('customer') },
      chat: chatOn ? { label: 'Chat with us', icon: 'chat', sf: 'message', onPress: () => setChat(true) } : null,
      search: { label: 'Search the site', icon: 'search', sf: 'magnifyingglass', onPress: () => push('Search', { path: '/search' }) } };
    return { portals: ports };
  }, [sw, side, staff, customer, askSignIn, alerts, chatOn]);
  return { buttons, chat: chat && site ? <Chat greeting={site.chat_greeting} onClose={() => setChat(false)} /> : null };
}

function press(props: BottomTabBarProps, key: string, name: string, on: boolean) {
  const e = props.navigation.emit({ type: 'tabPress', target: key, canPreventDefault: true });
  if (!on && !e.defaultPrevented) props.navigation.navigate(name);
}
function Bar({ props, portal, rail }: { props: BottomTabBarProps; portal: PortalDef; rail: boolean }) {
  const { c } = useTheme();
  const i = useSafeAreaInsets();
  const badges = useBadges();
  const tabs = portal.tabs.map((t, k) => {
    const r = props.state.routes[k]!, on = props.state.index === k, n = badges[`${portal.id}.${t.id}`] ?? 0;
    return (
      <Pressy key={t.id} role="tab" selected={on} label={n ? `${t.label}, ${n} new` : t.label} style={rail ? undefined : { flex: 1 }} onPress={() => press(props, r.key, r.name, on)}>
        <View style={{ minHeight: rail ? 62 : 56, alignItems: 'center', justifyContent: 'center', gap: 3, paddingTop: 4 }}>
          <View style={{ width: 52, alignItems: 'center' }}><Icon name={t.icon} size={24} color={on ? c.ink : c.text2} />{n ? <View style={{ position: 'absolute', top: -6, left: 30 }}><Count n={n} /></View> : null}</View>
          <Text numberOfLines={1} maxFontSizeMultiplier={FIXED_TEXT} style={{ color: on ? c.ink : c.text2, fontSize: 11, fontWeight: on ? '800' : '600' }}>{t.label}</Text>
        </View>
      </Pressy>
    );
  });
  if (rail) return <View style={{ ...LEFT, width: RAIL + i.left, paddingLeft: i.left, paddingTop: i.top, backgroundColor: c.card, borderRightWidth: 1, borderColor: c.line }}><ScrollView keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingVertical: space.s, paddingBottom: space.s + i.bottom }}><View accessibilityRole="tablist">{tabs}</View></ScrollView></View>;
  return <View accessibilityRole="tablist" style={{ flexDirection: 'row', backgroundColor: c.card, borderTopWidth: 1, borderColor: c.line, paddingBottom: i.bottom, paddingLeft: i.left, paddingRight: i.right }}>{tabs}</View>;
}
function Side({ props, sw }: { props: BottomTabBarProps; sw: Switch }) {
  const { c } = useTheme();
  const i = useSafeAreaInsets();
  const badges = useBadges();
  const line = (key: string, icon: IconName | null, label: string, on: boolean, n: number, go: () => void) => (
    <Pressy key={key} role="tab" selected={on} label={n ? `${label}, ${n} new` : label} onPress={go}>
      <View style={{ minHeight: HIT + 4, flexDirection: 'row', alignItems: 'center', gap: space.m, paddingHorizontal: space.m, borderRadius: 14, backgroundColor: on ? c.surface : 'transparent' }}>
        {icon ? <Icon name={icon} size={22} color={on ? c.ink : c.text2} /> : null}<Text style={{ flex: 1, color: on ? c.text : c.text2, fontSize: 16, fontWeight: on ? '800' : '600' }}>{label}</Text>{n ? <Count n={n} /> : null}
      </View>
    </Pressy>
  );
  return (
    <View style={{ ...LEFT, width: SIDE + i.left, borderRightWidth: 1, borderColor: c.line, backgroundColor: c.card, paddingTop: i.top, paddingLeft: i.left }}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={{ padding: space.m, gap: space.xs, paddingBottom: space.l + i.bottom }}>
        <View style={{ padding: space.m }}><Wordmark size={24} /></View>
        <View accessibilityRole="tablist" style={{ gap: space.xs }}>{sw.portal.tabs.map((t, k) => { const r = props.state.routes[k]!, on = props.state.index === k; return line(t.id, t.icon, t.label, on, badges[`${sw.portal.id}.${t.id}`] ?? 0, () => press(props, r.key, r.name, on)); })}</View>
        {sw.portals.length > 1 ? <View style={{ gap: space.xs, marginTop: space.l, borderTopWidth: 1, borderColor: c.line, paddingTop: space.l }}><Text style={{ color: c.text2, fontSize: 13, fontWeight: '700', paddingHorizontal: space.m }}>Go to</Text>{sw.portals.filter((p) => p.id !== sw.portal.id).map((p) => line(p.id, null, p.label, false, 0, () => sw.choose(p.id)))}</View> : null}
      </ScrollView>
    </View>
  );
}

export function Shell({ portals, pid, choose, target }: { portals: PortalDef[]; pid: string; choose: (id: string) => void; target: Target | null }) {
  const { tabs, two, edges } = useLayout();
  const portal = portals.find((p) => p.id === pid) ?? portals[0]!;
  const sw = useMemo<Switch>(() => ({ portals, portal, choose }), [portals, portal, choose]);
  // a place asked for from outside: wait until its portal is on screen, then open the tab and the page over it
  useEffect(() => {
    if (!target) return;
    let tries = 0, timer: ReturnType<typeof setTimeout> | undefined;
    const go = () => {
      const main = navRef.isReady() ? navRef.getRootState()?.routes.find((r) => r.name === 'Main') : undefined;
      const names = (main?.state as { routeNames?: string[] } | undefined)?.routeNames ?? [];
      if (portal.id === target.portal && names.includes(`${portal.id}:${target.tab}`)) openIn(`${portal.id}:${target.tab}`, target.name, target.params ?? {}, two);
      else if (tries++ < 60) timer = setTimeout(go, 50);
    };
    go();
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [target?.n, portal.id]);
  const bar = useCallback((p: BottomTabBarProps) => (tabs === 'side' ? <Side props={p} sw={sw} /> : <Bar props={p} portal={portal} rail={tabs === 'rail'} />), [tabs, sw, portal]);
  // Tabs at the left lie over room the pages leave free. Moving the bar before the pages instead would take every page out of the
  // window for a moment, and lists would lose their place each time the phone opens or folds.
  const free = tabs === 'bar' ? 0 : (tabs === 'side' ? SIDE : RAIL) + edges.left;
  const Wrap = portal.wrap ?? Plain;
  const { buttons, chat } = useButtons(sw, tabs === 'side');
  return (
    <ButtonsCtx.Provider value={buttons}>
    <Wrap key={portal.id}>
      <Tabs.Navigator tabBar={bar} backBehavior="firstRoute" screenOptions={{ headerShown: false, lazy: true, sceneStyle: { paddingLeft: free, backgroundColor: colors.bg } }}>
        {portal.tabs.map((t) => <Tabs.Screen key={t.id} name={`${portal.id}:${t.id}`} options={{ title: t.label }}>{() => <TabStack place={`${portal.id}:${t.id}`} root={t.root} title={t.title ?? t.label} beside={t.beside} />}</Tabs.Screen>)}
      </Tabs.Navigator>
    </Wrap>
    {chat}
    </ButtonsCtx.Provider>
  );
}
const Plain = ({ children }: { children: ReactNode }) => <>{children}</>;
