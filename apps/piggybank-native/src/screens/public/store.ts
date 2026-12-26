import { useEffect, useState } from 'react';
import { Linking } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import { http, isSample, pageHttp, siteBase } from '../../session';
import { useAuth } from '../../auth';
import { placeOf, sitePath } from '../../links';
import { createPublicApi } from '../../publicApi';
import { useNav } from '../../nav';
import { routeFor } from '../../routes';
import type { Shell } from '../../blocks';

// What the public pages keep on the phone: the cookie choice (the site's pb_c), the visitor id (the site's pb_v, only after
// Accept), and the chat key (the site's pb_chat). Neither is a secret about the person; the chat key is random from the server.
export const pub = createPublicApi(http, pageHttp);
const C = 'piggybank.consent', V = 'piggybank.vid', K = 'piggybank.chat';
export type Choice = 'yes' | 'no';
let choice: Choice | null | undefined = isSample ? 'no' : undefined;
export async function getConsent(): Promise<Choice | null> {
  if (choice === undefined) { const v = await SecureStore.getItemAsync(C).catch(() => null); choice = v === 'yes' || v === 'no' ? v : null; }
  return choice;
}
export async function setConsent(v: Choice): Promise<void> {
  choice = v; heard.forEach((f) => f(v));
  await SecureStore.setItemAsync(C, v).catch(() => undefined);
  if (v === 'no') await SecureStore.deleteItemAsync(V).catch(() => undefined);   // declining removes the visitor id, as on the site
}
/** The answer as a screen sees it: undefined while the phone is asked, null when the person was never asked. */
const heard = new Set<(v: Choice | null) => void>();
export function useConsent(): Choice | null | undefined {
  const [v, setV] = useState(choice);
  useEffect(() => { heard.add(setV); void getConsent().then(setV); return () => { heard.delete(setV); }; }, []);
  return v;
}
async function stored(name: string): Promise<string | null> {
  const have = await SecureStore.getItemAsync(name).catch(() => null);
  if (have) return have;
  const r = await pub.key();
  if (!r.ok) return null;
  await SecureStore.setItemAsync(name, r.data.key).catch(() => undefined);
  return r.data.key;
}
/** The visitor id, only when the person accepted the counter. */
export const visitorId = async (): Promise<string | null> => ((await getConsent()) === 'yes' ? stored(V) : null);
export const chatKey = (): Promise<string | null> => stored(K);

/** One page view, as the site's beacon sends it. Never shows an error. */
export async function beacon(kind: string, path: string): Promise<void> {
  try { const c = await getConsent(); await pub.track(kind, path.split('?')[0]!, c === 'yes' ? await visitorId() : null, c !== 'yes'); } catch { /* the beacon never breaks a page */ }
}

let shell: Shell | null = null;
export function useShell(): Shell | null {
  const [s, setS] = useState<Shell | null>(shell);
  useEffect(() => { if (shell) return; pub.shell().then((r) => { if (r.ok) { shell = r.data; setS(r.data); } }); }, []);
  return s;
}

/** Open a site address the way the person expects: a native screen over this one, or another app for an outside link. */
export function useOpen() {
  const nav = useNav();
  const { go } = useAuth();
  return (href: string) => {
    const site = sitePath(href), p = site && /^\/(app|account|investor|partners)(\/|\?|$)/.test(site) ? placeOf(site) : null;
    if (p) return go(p);   // the portals open through the same door as a link from outside
    if (site && /^\/(go|r|transparency\/statement)\//.test(site)) { Linking.openURL(`${siteBase}${site}`).catch(() => undefined); return; }
    const t = routeFor(site ?? href);
    if (t.kind === 'external') Linking.openURL(t.url).catch(() => undefined);
    else nav.push(t.name, t.params);
  };
}
/** The Telegram button: the site's /go/telegram, which makes the one-time token, then opens the bot. */
export function useTelegram(from: string) {
  const open = useOpen();
  return async () => {
    const r = await pub.telegram(from, await visitorId());
    if (r.ok && r.data.url) await Linking.openURL(r.data.url).catch(() => open('/contact?bot=soon'));
    else open('/contact?bot=soon');
  };
}
