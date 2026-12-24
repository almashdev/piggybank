import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Linking from 'expo-linking';
import * as Notifications from 'expo-notifications';
import { ThemeProvider } from '@almash/kit/native-app/theme';
import { PortalShell, type Portal } from '@almash/kit/native-app/PortalShell';
import { Button, H1, Screen, Skeleton } from '@almash/kit/native-app/ui';
import { ScreenGuard } from '@almash/kit/native-app/problem';
import { theme } from './src/theme';
import { AuthCtx } from './src/auth';
import { api, door, getStaffToken, getToken, setStaffToken, setToken, unlock, type StaffMe } from './src/session';
import { refreshAlerts, registerStaffAlerts, removeStaffAlerts } from './src/push';
import { holdTap, staffTapUrl, tapTab } from './src/pushTap';
import { SignIn } from './src/screens/SignIn';
import { StaffSignIn } from './src/screens/StaffSignIn';
import { publicTabs } from './src/portals/public';
import { accountTabs } from './src/portals/account';
import { staffTabs } from './src/portals/staff';
import { adminTabs } from './src/portals/admin';
import { investorTabs } from './src/portals/investor';

// One app, every portal the site has: Explore (the public site), My card (the customer portal), Team (staff), Admin and
// Investor. A person sees only the portals their sign-in allows; the public site is always open. Staff and Admin use a
// separate team sign-in (password and authenticator, like the site).
type Gate = { customer: boolean; staff: StaffMe | null };

function Root() {
  const [state, setState] = useState<'loading' | 'ready' | 'locked' | 'update'>('loading');
  const [gate, setGate] = useState<Gate>({ customer: false, staff: null });
  const [signing, setSigning] = useState<null | 'customer' | 'staff'>(null);
  const [tapOpen, setTapOpen] = useState<{ portal: string; tab: string; n: number } | undefined>(undefined);
  const check = useCallback(async () => {
    const m = await api.meta();
    if (!m.ok && m.code === 'update_app') return setState('update');
    let customer = false;
    if (await getToken()) {
      if (!(await unlock())) return setState('locked');
      const me = await api.me();
      if (!me.ok && me.code === 'auth') await setToken(null); else customer = me.ok;
      if (customer) refreshAlerts().catch(() => {});
    }
    let staff: StaffMe | null = null;
    if (await getStaffToken()) { const s = await door.me(); if (s.ok) staff = s.data; else if (s.code === 'auth') await setStaffToken(null); }
    setGate({ customer, staff });
    setState('ready');
  }, []);
  useEffect(() => { Promise.resolve().then(check); }, [check]);
  // a team phone alert: after the second step this phone is registered for them; a tap opens its page under Team (src/pushTap.ts)
  const staffId = gate.staff?.aal === 'aal2' ? gate.staff.staff_id : null;
  useEffect(() => { if (staffId) registerStaffAlerts().catch(() => {}); }, [staffId]);
  useEffect(() => {
    const take = (r: Notifications.NotificationResponse | null) => { const u = staffTapUrl(r?.notification.request.content.data); if (u) { holdTap(u); setTapOpen((o) => ({ portal: 'team', tab: tapTab(u), n: (o?.n ?? 0) + 1 })); } };
    void Notifications.getLastNotificationResponseAsync().then(take).catch(() => {});
    const sub = Notifications.addNotificationResponseReceivedListener(take);
    return () => sub.remove();
  }, []);
  // coming back to the app asks for Face ID or fingerprint again, when it is on
  useEffect(() => {
    if (state !== 'ready') return;
    const s = AppState.addEventListener('change', (a) => { if (a === 'active') unlock().then((ok) => { if (!ok) setState('locked'); }); });
    return () => s.remove();
  }, [state]);
  if (state === 'loading') return <Screen><Skeleton lines={5} /></Screen>;
  if (state === 'update') return <Screen><H1>Update PiggyBank</H1><Button title="Open the store" onPress={() => Linking.openURL('https://piggybank.cards')} /></Screen>;
  if (state === 'locked') return <Screen><H1>PiggyBank is locked</H1><Button title="Unlock" onPress={check} /></Screen>;
  if (signing === 'customer') return <SignIn onDone={() => { setSigning(null); check(); }} />;
  if (signing === 'staff') return <StaffSignIn onDone={(me) => { setSigning(null); setGate((g) => ({ ...g, staff: me })); }} />;
  const need = (kind: 'customer' | 'staff', label: string) => () => <Screen><H1>{label}</H1><Button title="Sign in" onPress={() => setSigning(kind)} /></Screen>;
  const wrap = (ok: boolean, kind: 'customer' | 'staff', label: string, tabs: Portal['tabs']): Portal['tabs'] => (ok ? tabs : tabs.map((t) => ({ ...t, render: need(kind, label) })));
  const signedOut = async () => { await setToken(null); setGate((g) => ({ ...g, customer: false })); };
  const staffOut = async () => { await removeStaffAlerts().catch(() => {}); await door.signOut().catch(() => null); await setStaffToken(null); setGate((g) => ({ ...g, staff: null })); };
  const isAdmin = gate.staff?.role === 'admin' || gate.staff?.role === 'super_admin';
  const portals: Portal[] = [
    { id: 'explore', label: 'Explore', role: 'public', tabs: publicTabs },
    { id: 'card', label: 'My card', role: 'customer', tabs: wrap(gate.customer, 'customer', 'Sign in to see your card', accountTabs) },
    { id: 'team', label: 'Team', role: 'staff', tabs: wrap(!!gate.staff, 'staff', 'Team sign-in', staffTabs) },
    { id: 'admin', label: 'Admin', role: 'manager', tabs: wrap(isAdmin, 'staff', 'Admin sign-in', adminTabs) },
    { id: 'investor', label: 'Investor', role: 'investor', tabs: investorTabs }
  ];
  return (
    <AuthCtx.Provider value={{ staff: gate.staff, customer: gate.customer, signOutCustomer: signedOut, signOutStaff: staffOut }}>
      <PortalShell open={tapOpen} portals={portals} roles={['customer', 'staff', 'investor', ...(isAdmin ? ['manager'] : [])]} />
    </AuthCtx.Provider>
  );
}

export default function App() {
  return <SafeAreaProvider><ThemeProvider theme={theme}><StatusBar style="light" /><ScreenGuard><Root /></ScreenGuard></ThemeProvider></SafeAreaProvider>;
}
