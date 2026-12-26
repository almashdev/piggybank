import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView, initialWindowMetrics } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Linking from 'expo-linking';
import * as QuickActions from 'expo-quick-actions';
import { DarkTheme, NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { colors } from './src/theme';
import { ThemeProvider, space } from './src/ui/theme';
import { Button, P, Pressy, Screen, Sheet, Skeleton } from './src/ui/ui';
import { Cover, CoverCtx } from './src/ui/cover';
import { Icon } from './src/icons';
import { AuthCtx, type Auth } from './src/auth';
import { api, biometricOn, door, getInvestorToken, getStaffToken, getToken, investorApi, lastStaff, onEnded, rememberStaff, setBiometric, setStaffToken, setToken, siteBase, unlock, type StaffMe } from './src/session';
import type { Meta } from './src/api';
import { acct } from './src/account-api';
import { clearBadges, setBadges } from './src/badges';
import { androidTaps, iosTaps } from './src/taps';
import { forget, sweep, turnCopies } from './src/offline';
import { setViewing, viewing } from './src/view';
import { covered, onAppState, type Away } from './src/lock';
import { placeOf, type Place } from './src/links';
import { endAlerts, prepareAlerts, refreshAlerts, registerStaffAlerts, removeStaffAlerts } from './src/push';
import { UploadTray } from '@almash/kit/native-app/upload-parts';
import { dropFiles, signedInAs, uploads, usePhone } from './src/uploads';
import { Shell, type PortalDef, type Target } from './src/shell';
import { setHere } from '@almash/kit/native-app/problem';
import { Boundary, Over, barLook, navRef } from './src/nav';
import { QUICK, quickRoles } from './src/quick';
import { glance } from './src/glance';
import { alertOpened } from './src/screens/staff/kit';
import { useAlertTaps, useGlance, useQuickActions } from '@almash/kit/native-app/useGlance';
import { SignIn } from './src/screens/SignIn';
import { StaffSignIn } from './src/screens/StaffSignIn';
import { investorSignedIn, useInvestorToken } from './src/screens/investor/state';
import { publicPortal } from './src/portals/public';
import { accountPortal } from './src/portals/account';
import { viewPortal } from './src/screens/account/ViewFrame';
import { growthPlace } from './src/growthRole';
import { growthPortal, staffPortal } from './src/portals/staff';
import { adminPortal } from './src/portals/admin';
import { investorPortal } from './src/portals/investor';

// One app, every portal the site has. A person sees only the portals their sign-in allows: a visitor gets the public pages, a
// cardholder starts on My card, the team gets Team (and Admin). The app opens at once with what the phone already knows, then
// asks the server. Links, tapped alerts and shortcuts all become one Place (src/links.ts) and open here.
const Root = createNativeStackNavigator<any>();
const navTheme = { ...DarkTheme, colors: { ...DarkTheme.colors, primary: colors.ink, background: colors.bg, card: colors.bg, text: colors.text, border: colors.line } };

function Main() {
  const phone = usePhone();
  const [turn, setTurn] = useState(0);   // counts sign-ins: another person on the phone reads the widget again
  const [state, setState] = useState<'loading' | 'ready' | 'update'>('loading');
  const [customer, setCustomer] = useState(false);
  const [staff, setStaff] = useState<StaffMe | null>(null);
  const investor = useInvestorToken();
  const [meta, setMeta] = useState<Meta | null>(null);
  const [pid, setPid] = useState('explore');
  const [target, setTarget] = useState<Target | null>(null);
  const [view, setView] = useState<string | null>(null);   // the cardholder whose account a team member looks at
  const [say, setSay] = useState<{ title: string; text: string } | null>(null);
  const [locked, setLocked] = useState(false);
  const [front, setFront] = useState(true);
  const prompting = useRef(false), away = useRef<Away>({ since: null }), held = useRef<Place | null>(null), after = useRef<Place | null>(null);
  const now = useRef({ customer, staff, ready: false, locked: false });
  useEffect(() => { now.current = { customer, staff, ready: state === 'ready', locked }; }, [customer, staff, state, locked]);

  // the view ends here at once, and on the server (which ends it by itself after its minutes)
  const endView = useCallback((tell = true): string | null => {
    const v = viewing();
    if (!v) return null;
    setViewing(null); turnCopies(); setView(null); setPid('team');
    if (tell) void door.do('staff', 'view_as_exit').catch(() => null);
    return v.id;
  }, []);
  const signedOut = useCallback(async (server: boolean) => {
    endView();   // first: what follows is about the person's own card account
    if (server) { await dropFiles('card'); await endAlerts(!!now.current.staff); }
    await setToken(null); await forget(); clearBadges('card');
    setCustomer(false); setPid((p) => (p === 'card' ? 'explore' : p));
  }, [endView]);
  const staffOut = useCallback(async (server: boolean) => {
    endView(server);
    if (server) { await dropFiles('team'); await removeStaffAlerts().catch(() => {}); await door.signOut().catch(() => null); }
    await setStaffToken(null); clearBadges('team'); setStaff(null); setPid((p) => (p === 'team' || p === 'admin' ? (now.current.customer ? 'card' : 'explore') : p));
  }, [endView]);
  const askSignIn = useCallback((kind: 'customer' | 'staff') => { if (navRef.isReady()) navRef.navigate(kind === 'staff' ? 'StaffSignIn' : 'SignIn'); }, []);

  const go = useCallback(async (p: Place): Promise<void> => {
    if (!now.current.ready || now.current.locked || !navRef.isReady()) { held.current = p; return; }
    const open = (t: Omit<Target, 'n'>) => { if (navRef.canGoBack() && ['SignIn', 'StaffSignIn'].includes(navRef.getCurrentRoute()?.name ?? '')) navRef.goBack(); setPid(t.portal); setTarget((o) => ({ ...t, n: (o?.n ?? 0) + 1 })); };
    if (viewing()) {   // the pages of the person looked at stay among themselves
      if (p.k === 'go' && p.portal === 'card') open({ portal: 'card', tab: p.tab, name: p.name, params: p.params });
      else setSay({ title: 'Leave this view first', text: 'You are looking at a cardholder\'s account. Press Leave at the bottom, then open that page.' });
      return;
    }
    if (p.k === 'verify') {
      const r = await api.exchange(p.t);
      if (r.ok) await signedIn(r.data.token); else { setSay({ title: 'That link did not sign you in', text: r.error }); if (!now.current.customer) askSignIn('customer'); }
    } else if (p.k === 'email') {
      const r = await api.emailChange(p.stop ? { stop: p.t } : { token: p.t });
      if (r.ok && !p.stop && !r.data.waiting) { await signedOut(false); askSignIn('customer'); }
      setSay({ title: !r.ok ? 'That link did not work' : p.stop ? 'The change is stopped' : r.data.waiting ? 'Address confirmed' : 'Email address changed', text: r.ok ? r.data.say : r.error });
    } else if (p.k === 'investor') {
      const r = await investorApi.post<{ token: string }>('/investor/use-link', { link: p.link });
      if (r.ok) { await investorSignedIn(r.data.token); open({ portal: 'investor', tab: 'home' }); } else setSay({ title: 'That link did not sign you in', text: r.error });
    } else if (p.k === 'sign-in') { if (now.current.customer) open({ portal: 'card', tab: 'card' }); else askSignIn('customer'); }
    else if (p.k === 'freeze') {
      if (!now.current.customer) { after.current = p; return askSignIn('customer'); }
      open({ portal: 'card', tab: 'card' });
      const r = await acct.act('card_freeze');
      setSay({ title: r.ok ? 'Your cards are frozen' : 'Your cards were not frozen', text: r.ok ? 'No payment goes through until you unfreeze them with your PIN, under Cards.' : `${r.error} You can freeze each card under Cards.` });
      setTarget((o) => (o ? { ...o, n: o.n + 1 } : o));
    } else {
      if (p.portal === 'card' && !now.current.customer) { after.current = p; return askSignIn('customer'); }
      if ((p.portal === 'team' || p.portal === 'admin') && !now.current.staff) { after.current = p; return askSignIn('staff'); }
      if (p.portal === 'admin' && now.current.staff?.role !== 'admin' && now.current.staff?.role !== 'super_admin') return void go({ k: 'go', portal: 'team', tab: 'today' });
      const to = now.current.staff?.role === 'growth' ? growthPlace(p) : p;
      open({ portal: to.portal, tab: to.tab, name: to.name, params: to.params });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [askSignIn, signedOut]);
  const viewAccount = useCallback(async (id: string, name: string) => {
    const r = await door.viewAs(id);
    if (!r.ok) return r.error;
    turnCopies(); setViewing({ id, name, token: r.data.token }); setView(id); clearBadges('card');
    setPid('card'); setTarget((o) => ({ portal: 'card', tab: 'card', n: (o?.n ?? 0) + 1 }));
    return null;
  }, []);
  const leaveView = useCallback(async () => { const id = endView(); if (id) void go({ k: 'go', portal: 'team', tab: 'more', name: 'StaffCardholdersItem', params: { id, tab: 'actions' } }); }, [endView, go]);
  const signedIn = useCallback(async (token: string) => {
    if (now.current.customer) await forget();   // another account on the same phone never sees the last one's copy
    await setToken(token);
    now.current = { ...now.current, customer: true };
    setCustomer(true); setTurn((n) => n + 1);
    void signedInAs('card');
    refreshAlerts().catch(() => {});
    const next = after.current; after.current = null;
    void go(next ?? { k: 'go', portal: 'card', tab: 'card' });
  }, [go]);
  const staffIn = useCallback((me: StaffMe) => {
    void rememberStaff(me);
    void signedInAs('team');
    now.current = { ...now.current, staff: me };
    setStaff(me); setTurn((n) => n + 1);
    const next = after.current; after.current = null;
    void go(next ?? { k: 'go', portal: 'team', tab: 'today' });
  }, [go]);

  const doUnlock = useCallback(async () => {
    if (prompting.current) return;
    prompting.current = true;
    const ok = await unlock().catch(() => false);
    prompting.current = false;
    if (ok) { away.current = { since: null }; setLocked(false); }
  }, []);
  // start: what the phone knows first, the server after
  useEffect(sweep, []);
  useEffect(() => {
    const start = async () => {
      prepareAlerts().catch(() => {});
      const [t, s, i, lock] = await Promise.all([getToken(), getStaffToken(), getInvestorToken(), biometricOn()]);
      const who = s ? await lastStaff() : null;
      setCustomer(!!t); setStaff(who); setPid(t ? 'card' : who ? 'team' : 'explore');
      if (lock && (t || s || i)) { setLocked(true); void doUnlock(); }
      setState('ready');
      api.meta().then((m) => { if (m.ok) setMeta(m.data); else if (m.code === 'update_app') setState('update'); });
      if (t) refreshAlerts().catch(() => {});
      if (s) { const m = await door.me(); if (m.ok) { setStaff(m.data); void rememberStaff(m.data); } else if (m.code === 'auth') await staffOut(false); }
    };
    // an alert can start the app behind the Lock Screen (it renews the widget): the Keychain and Face ID wait for the front
    if (AppState.currentState !== 'background') { void start(); return; }
    let begun = false;
    const front = (a: string) => { if (a === 'active' && !begun) { begun = true; void start(); } };
    const s = AppState.addEventListener('change', front);
    front(AppState.currentState);   // it may have come to the front before the listener stood
    return () => s.remove();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // the server says a session is over: offer the sign-in at once, on every page
  useEffect(() => {
    onEnded((who) => {
      if (who === 'customer' && viewing()) { const id = endView(false); setSay({ title: 'The view has ended', text: 'A read-only view lasts a short time. Open it again from the cardholder\'s page.' }); if (id) void go({ k: 'go', portal: 'team', tab: 'more', name: 'StaffCardholdersItem', params: { id, tab: 'actions' } }); }
      else if (who === 'customer' && now.current.customer) { now.current = { ...now.current, customer: false }; void signedOut(false).then(() => { askSignIn('customer'); setSay({ title: 'Sign in again', text: 'Your session on this phone has ended.' }); }); }
      else if (who === 'staff' && now.current.staff) void door.me().then((m) => { if (!m.ok && m.code === 'auth' && now.current.staff) { now.current = { ...now.current, staff: null }; void staffOut(false).then(() => askSignIn('staff')); } });
      else if (who === 'investor') void investorSignedIn(null);
    });
  }, [askSignIn, signedOut, staffOut, endView, go]);
  // links, tapped alerts and the menu on the icon; the one that started the app counts once
  const openUrl = useCallback((u: string | null) => { const p = placeOf(u); if (now.current.staff) alertOpened(u); if (p) { endView(); void go(p); } }, [go, endView]);
  useEffect(() => {
    Linking.getInitialURL().then(openUrl).catch(() => {});
    const s = Linking.addEventListener('url', (e) => openUrl(e.url));
    return () => s.remove();
  }, [openUrl]);
  const ready = state === 'ready';
  const roles = useMemo(() => quickRoles(customer, staff?.role ?? null), [customer, staff?.role]);
  useAlertTaps(iosTaps, androidTaps, openUrl, ready);
  useQuickActions(QuickActions, QUICK, roles, openUrl, ready);
  useGlance(glance, [...roles, staff?.aal, turn].join(), ready);
  const release = useCallback(() => { const p = held.current; if (p && now.current.ready && !now.current.locked && navRef.isReady()) { held.current = null; void go(p); } }, [go]);
  useEffect(() => { const t = setTimeout(release, 0); return () => clearTimeout(t); }, [state, locked, release]);
  // the cover while another app is in front, and Face ID after a real time away
  useEffect(() => {
    const s = AppState.addEventListener('change', (st) => {
      setFront(!covered(st, prompting.current));
      const r = onAppState(away.current, st, Date.now(), prompting.current);
      away.current = r.away;
      if (r.ask) void biometricOn().then((on) => { if (on && (now.current.customer || now.current.staff || investor)) { setLocked(true); void doUnlock(); } });
    });
    return () => s.remove();
  }, [doUnlock, investor]);
  // the numbers on the tabs and the widget, once a minute while the app is open
  const staffId = staff?.aal === 'aal2' ? staff.staff_id : null;
  useEffect(() => { if (staffId) registerStaffAlerts().catch(() => {}); }, [staffId]);
  useEffect(() => {
    if (locked || !front) return;
    const ask = () => {
      if (customer && !view) void api.updates().then((r) => { if (r.ok) setBadges({ 'card.updates': r.data?.unread ?? 0 }); });
      if (staffId && staff?.role !== 'growth') void door.read<{ unanswered?: number; leads_unowned?: number; alerts_unseen?: number }>('staff', 'dashboard').then((r) => { if (r.ok) setBadges({ 'team.inbox': r.data?.unanswered ?? 0, 'team.leads': r.data?.leads_unowned ?? 0, 'team.today': r.data?.alerts_unseen ?? 0 }); });
    };
    ask();
    const t = setInterval(() => { ask(); void glance.run(true); }, 60_000);
    return () => clearInterval(t);
  }, [customer, view, staffId, staff?.role, locked, front]);

  const isAdmin = staff?.role === 'admin' || staff?.role === 'super_admin';
  const portals = useMemo<PortalDef[]>(() => (view ? [viewPortal] : [...(customer ? [accountPortal] : []), ...(staff ? [staff.role === 'growth' ? growthPortal : staffPortal] : []), ...(isAdmin ? [adminPortal] : []), ...(investor || pid === 'investor' ? [investorPortal] : []), publicPortal]), [view, customer, staff, isAdmin, investor, pid]);
  const auth = useMemo<Auth>(() => ({ staff, customer: customer || !!view, test: !!meta?.test, signOutCustomer: () => signedOut(true), signOutStaff: () => staffOut(true), askSignIn, signedIn, staffIn, go: (p) => { void go(p); }, viewAccount, leaveView }), [viewAccount, leaveView, view, staff, customer, meta, signedOut, staffOut, askSignIn, signedIn, staffIn, go]);
  const cover = useMemo(() => ({ on: !front && (customer || !!staff || !!investor), locked, unlock: () => { void doUnlock(); }, out: async () => { await setBiometric(false); await signedOut(true); if (now.current.staff) await staffOut(true); await investorSignedIn(null); setLocked(false); } }), [front, customer, staff, investor, locked, doUnlock, signedOut, staffOut]);

  if (state === 'loading') return <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}><Screen><Skeleton lines={5} /></Screen></SafeAreaView>;
  if (state === 'update') {
    const store = Platform.OS === 'ios' ? meta?.store?.ios ?? 'https://apps.apple.com/search?term=PiggyBank%20card' : 'https://play.google.com/store/apps/details?id=cards.piggybank.app';
    return <SafeAreaView style={{ flex: 1, backgroundColor: colors.bg }}><Screen><P>There is a newer PiggyBank app. Update it to go on. Your card keeps working.</P><Button title="Open the store" onPress={() => { Linking.openURL(store).catch(() => Linking.openURL(siteBase)); }} /></Screen></SafeAreaView>;
  }
  const Close = () => <Pressy label="Close" onPress={() => navRef.goBack()}><View style={{ width: 44, alignItems: 'center' }}><Icon name="close" size={22} color={colors.text} /></View></Pressy>;
  // the whole window: a page sheet has its own size and edges on a folding phone, and a drag that closes it would lose what was typed
  const modal = { presentation: 'fullScreenModal' as const, animation: 'slide_from_bottom' as const, headerLeft: () => null, headerRight: Close };
  return (
    <AuthCtx.Provider value={auth}>
      <CoverCtx.Provider value={cover}>
        <View style={{ flex: 1, backgroundColor: colors.bg }}>
          <NavigationContainer ref={navRef} theme={navTheme} onReady={release} onStateChange={() => { const r = navRef.getCurrentRoute(); setHere(`/${(r?.params as { name?: string } | undefined)?.name ?? r?.name ?? ''}`); }}>
            <Root.Navigator screenOptions={barLook}>
              <Root.Screen name="Main" options={{ headerShown: false }}>{() => <Boundary><Shell portals={portals} pid={pid} choose={setPid} target={target} /></Boundary>}</Root.Screen>
              <Root.Screen name="SignIn" options={{ ...modal, title: 'Sign in' }} listeners={{ beforeRemove: () => { if (!now.current.customer) after.current = null; } }}>{() => <Over><SignIn /></Over>}</Root.Screen>
              <Root.Screen name="StaffSignIn" options={{ ...modal, title: 'Team sign-in' }}>{() => <Over><StaffSignIn /></Over>}</Root.Screen>
            </Root.Navigator>
          </NavigationContainer>
          <Sheet open={!!say} onClose={() => setSay(null)} title={say?.title ?? ''}><P>{say?.text ?? ''}</P><View style={{ paddingTop: space.s }}><Button title="OK" onPress={() => setSay(null)} /></View></Sheet>
          <UploadTray box={uploads} user={phone} open={() => {}} bottom={56} />
          <Cover />
        </View>
      </CoverCtx.Provider>
    </AuthCtx.Provider>
  );
}

export default function App() {
  return <SafeAreaProvider initialMetrics={initialWindowMetrics}><ThemeProvider><StatusBar style="light" /><Boundary><Main /></Boundary></ThemeProvider></SafeAreaProvider>;
}
