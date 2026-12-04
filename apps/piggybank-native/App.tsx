import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { NavigationContainer, DefaultTheme, DarkTheme, type LinkingOptions } from '@react-navigation/native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import * as Linking from 'expo-linking';
import { ThemeProvider, useTheme, Screen, H1, Button, Skeleton } from './src/ui';
import { api, getToken, setToken, unlock } from './src/session';
import { refreshAlerts } from './src/push';
import { SignIn } from './src/screens/SignIn';
import { CardScreen } from './src/screens/Card';
import { Updates } from './src/screens/Updates';
import { Support } from './src/screens/Support';
import { Settings } from './src/screens/Settings';

type TabList = { Card: undefined; Updates: undefined; Support: undefined; Settings: undefined };
const T = createBottomTabNavigator<TabList>();
// Links from emails (universal links and app links on piggybank.cards/account) open the matching tab.
const linking: LinkingOptions<TabList> = { prefixes: ['https://piggybank.cards', 'piggybank://', Linking.createURL('/')], config: { screens: { Card: 'account', Updates: 'account/updates', Support: 'account/support', Settings: 'account/settings' } } };

function Main({ signedOut }: { signedOut: () => void }) {
  const { c } = useTheme();
  const base = c.bg === '#0B0B10' ? DarkTheme : DefaultTheme;
  return (
    <NavigationContainer linking={linking} theme={{ ...base, colors: { ...base.colors, primary: c.ink, background: c.bg, card: c.card, text: c.text, border: c.line } }}>
      <T.Navigator screenOptions={{ tabBarActiveTintColor: c.ink, tabBarLabelStyle: { fontSize: 12 } }}>
        <T.Screen name="Card" options={{ title: 'Card' }}>{({ navigation }) => <CardScreen openSupport={() => navigation.navigate('Support')} />}</T.Screen>
        <T.Screen name="Updates" options={{ title: 'Updates' }} component={Updates} />
        <T.Screen name="Support" options={{ title: 'Support' }} component={Support} />
        <T.Screen name="Settings" options={{ title: 'Settings' }}>{() => <Settings signedOut={signedOut} />}</T.Screen>
      </T.Navigator>
    </NavigationContainer>
  );
}

function Root() {
  const [state, setState] = useState<'loading' | 'out' | 'locked' | 'in' | 'update'>('loading');
  const check = useCallback(async () => {
    const m = await api.meta();
    if (!m.ok && m.code === 'update_app') return setState('update');
    if (!(await getToken())) return setState('out');
    if (!(await unlock())) return setState('locked');
    const me = await api.me();
    if (!me.ok && me.code === 'auth') { await setToken(null); return setState('out'); }
    setState('in'); refreshAlerts().catch(() => {});
  }, []);
  useEffect(() => { Promise.resolve().then(check); }, [check]);
  // coming back to the app asks for Face ID or fingerprint again, when it is on
  useEffect(() => {
    if (state !== 'in') return;
    const s = AppState.addEventListener('change', (a) => { if (a === 'active') unlock().then((ok) => { if (!ok) setState('locked'); }); });
    return () => s.remove();
  }, [state]);
  if (state === 'loading') return <Screen><Skeleton rows={4} /></Screen>;
  if (state === 'update') return <Screen><H1>Update PiggyBank</H1><Button title="Open the store" onPress={() => Linking.openURL('https://piggybank.cards')} /></Screen>;
  if (state === 'out') return <SignIn onDone={check} />;
  if (state === 'locked') return <Screen><H1>PiggyBank is locked</H1><Button title="Unlock" onPress={check} /></Screen>;
  return <Main signedOut={() => setState('out')} />;
}

export default function App() {
  return <SafeAreaProvider><ThemeProvider><StatusBar style="light" /><Root /></ThemeProvider></SafeAreaProvider>;
}
