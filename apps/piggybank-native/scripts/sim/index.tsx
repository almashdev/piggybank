// The app's entry on a Simulator only: prepare.mjs names it in package.json on the Mac that builds for the Simulator, so it is never
// in a build for a phone. It asks the demo stack on the same Mac (stack.mjs) who is signed in, keeps that made-up person's sign-in
// in the Keychain, and starts the real app. Errors go to the demo stack too, never to the live site.
import { useEffect, useState, type ComponentType } from 'react';
import { registerRootComponent } from 'expo';
import Constants from 'expo-constants';
import * as SecureStore from 'expo-secure-store';
import { File, Paths } from 'expo-file-system';
import { startErrorReports } from '@almash/kit/native-app/problem';
import { forget } from '../../src/offline';

const extra = Constants.expoConfig?.extra as { apiBase: string; people: string };
const KEYS = ['piggybank.token', 'piggybank.staff', 'piggybank.staff.me', 'piggybank.investor', 'piggybank.consent', 'piggybank.biometric', 'piggybank.chat', 'piggybank.vid'];
const opts = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

async function signIn() {
  const { who, store } = (await (await fetch(`${extra.people}/person`)).json()) as { who: string; store: Record<string, string> };
  const said = new File(Paths.document, 'chat-ai-allowed'); if (said.exists) said.delete();   // each start asks again before a chat message (kit AiAsk), so the walk always meets the question
  if ((await SecureStore.getItemAsync('sim.who', opts)) === who) return;   // a link that starts the app again keeps what the app itself kept
  await forget();
  for (const k of KEYS) { const v = store[k]; if (v) await SecureStore.setItemAsync(k, v, opts); else await SecureStore.deleteItemAsync(k, opts); }
  await SecureStore.setItemAsync('sim.who', who, opts);
}
function Demo() {
  const [App, setApp] = useState<ComponentType | null>(null);
  useEffect(() => { signIn().catch((e) => console.error('no demo person', e)).finally(() => { const real = (require('../../App') as { default: ComponentType }).default; setApp(() => real); }); }, []);
  return App ? <App /> : null;
}
startErrorReports({ url: extra.apiBase.replace('/api/m/v1', '/api/track'), version: 'simulator' });
registerRootComponent(Demo);
