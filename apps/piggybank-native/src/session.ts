import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import * as Application from 'expo-application';
import { createClient } from '@almash/kit/native-app/api-core';
import { createApi } from './api';
import * as Crypto from 'expo-crypto';
import { startSaved } from '@almash/kit/native-app/saved-files';
import { KEEP } from './kept';
import { timed, withHeader } from './net';
import { demo } from './demo';
import { cardToken, endsNow } from './view';

// The tokens live in the Keychain or Keystore only (never AsyncStorage), readable only while the phone is unlocked. The
// customer, the team and the investor each have their own, so one sign-out never touches another.
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
const extra = (Constants.expoConfig?.extra ?? {}) as { apiBase?: string; build?: number };
export const apiBase = extra.apiBase ?? 'https://piggybank.cards/api/m/v1';
export const siteBase = apiBase.replace(/\/api\/m\/v1$/, '');
/** The number the store gave this build (the build service counts it up). The server compares it with its oldest allowed build. */
export const build = Number(Application.nativeBuildVersion) || extra.build || 1;
export const platform: 'ios' | 'android' = Platform.OS === 'android' ? 'android' : 'ios';

const sample = demo(apiBase);   // the sample build only, never a store build
/** True in the sample build. */
export const isSample = !!sample;
function keep(name: string) {
  let cached: string | null | undefined = sample && name !== 'piggybank.staff.me' ? 'sample' : undefined;
  // throws while the phone is locked: only a real answer is kept, or an app that an alert started would call the person signed out
  const peek = async (): Promise<string | null> => (cached === undefined ? (cached = await SecureStore.getItemAsync(name, opts)) : cached);
  return {
    peek, get: (): Promise<string | null> => peek().catch(() => null),
    set: async (t: string | null): Promise<void> => { cached = t; if (t) await SecureStore.setItemAsync(name, t, opts); else await SecureStore.deleteItemAsync(name, opts); }
  };
}
const customer = keep('piggybank.token'), staff = keep('piggybank.staff'), investor = keep('piggybank.investor'), staffWho = keep('piggybank.staff.me');
export const getToken = customer.get, setToken = customer.set, getStaffToken = staff.get, getInvestorToken = investor.get, setInvestorToken = investor.set;
/** Who is signed in, for the widget: throws while the Keychain is closed. */
export const peekSignIns = async () => ({ customer: await customer.peek(), staff: await staff.peek() });
export async function setStaffToken(t: string | null): Promise<void> { await staff.set(t); if (!t) await staffWho.set(null); }
/** Who the team session belongs to, kept so the Team tabs open without a signal. The server checks the role on every call. */
export const lastStaff = async (): Promise<StaffMe | null> => { try { return sample ? await door.me().then((m) => (m.ok ? m.data : null)) : JSON.parse((await staffWho.get()) ?? 'null') as StaffMe | null; } catch { return null; } };
export const rememberStaff = (me: StaffMe): Promise<void> => staffWho.set(JSON.stringify(me));

/** Told when the server says a session is over, so the app can offer the sign-in at once. */
type Who = 'customer' | 'staff' | 'investor';
let tell: (who: Who) => void = () => {};
export const onEnded = (f: (who: Who) => void): void => { tell = f; };
// A random name for this install, made once and kept in the Keychain or Keystore. The server knows a phone again by it, so a sign-in
// on the same phone raises no alert. It says nothing about the phone or the person.
const INSTALL = 'piggybank.install';
let install: Promise<string | null> | null = null;
const installId = () => (install ??= (async () => {
  const had = await SecureStore.getItemAsync(INSTALL, opts).catch(() => null);
  if (had) return had;
  const id = `${Crypto.randomUUID()}${Crypto.randomUUID()}`.replace(/-/g, '');
  await SecureStore.setItemAsync(INSTALL, id, opts).catch(() => {});
  return id;
})());
const raw = (sample ?? withHeader(fetch as unknown as Parameters<typeof withHeader>[0], 'x-pb-install', installId)) as unknown as Parameters<typeof timed>[0];
const cardOver = (_: string, auth: string) => { if (endsNow(auth)) tell('customer'); };
const client = (who: Who | null, token: () => Promise<string | null>) => createClient(apiBase, build, 'x-pb-build', token, timed(raw, who === 'customer' ? cardOver : who ? () => tell(who) : undefined));

const mine = cardToken(getToken);
export const api = createApi(apiBase, build, mine, timed(raw, cardOver));
export const http = client('customer', mine);
/** The public pages kept for a moment without a signal (src/kept.ts). They belong to nobody: the sign-in goes on under the copy. */
export const pages = sample ? null : startSaved({ base: apiBase, keep: KEEP, version: Constants.expoConfig?.version ?? '0' });
const open = timed(raw), bearer = async () => { const t = await mine(); return t ? `Bearer ${t}` : null; };
export const pageHttp = pages ? createClient(apiBase, build, 'x-pb-build', async () => null, pages.wrap(withHeader(open as unknown as Parameters<typeof withHeader>[0], 'authorization', bearer) as unknown as typeof open)) : http;
export const staffHttp = client('staff', getStaffToken);
export const investorApi = client('investor', getInvestorToken);
/** The widget's calls: the sign-in it just read, and an ended one is not told to the person from here. */
export const withSignIn = (t: string) => client(null, async () => t);
/** No token: a partner's private page, where the link is the key. */
export const openApi = client(null, async () => null);

/** Face ID, fingerprint or the phone's passcode, when the person turned it on in Settings. It guards every session on the phone. */
const LOCK = 'piggybank.biometric';
export const biometricOn = async () => (await SecureStore.getItemAsync(LOCK).catch(() => null)) === '1';
export async function setBiometric(on: boolean): Promise<string | null> {
  if (on) {
    if (!((await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync()))) return 'Set up Face ID or a fingerprint in your phone settings first, then turn this on.';
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Turn on unlock for PiggyBank' });
    if (!r.success) return 'Unlock was not turned on. Try again.';
  }
  await SecureStore.setItemAsync(LOCK, on ? '1' : '0');
  return null;
}
export async function unlock(): Promise<boolean> {
  if (!(await biometricOn())) return true;
  const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock PiggyBank', fallbackLabel: 'Use passcode' });
  return r.success;
}

export type Tier = 'staff' | 'admin' | 'super';
/** The staff and Admin door: the same named reads and writes the website's pages use. The database checks the role every time. */
export const door = {
  read: <T,>(tier: Tier, name: string, p: Record<string, unknown> = {}) => staffHttp.post<T>('/staff/read', { tier, name, p }),
  do: <T,>(tier: Tier, name: string, p: Record<string, unknown> = {}) => staffHttp.post<T>('/staff/do', { tier, name, p }),
  signIn: (email: string, password: string) => staffHttp.post<{ token: string; me: StaffMe | null }>('/staff/sign-in', { email, password }),
  secondFactor: (code: string) => staffHttp.post<{ me: StaffMe }>('/staff/second-factor', { code }),
  enrolStart: () => staffHttp.post<{ secret: string; uri: string }>('/staff/enrol/start', {}),
  enrolConfirm: (code: string) => staffHttp.post<{ codes: string[] }>('/staff/enrol/confirm', { code }),
  me: () => staffHttp.get<StaffMe>('/staff/me'),
  /** One cardholder's own pages, read only, for an Admin (src/view.ts). */
  viewAs: (id: string) => staffHttp.post<{ token: string }>('/staff/view-as', { id }),
  signOut: () => staffHttp.post<Record<string, never>>('/staff/sign-out', {}),
  pushRegister: (token: string, platform: 'ios' | 'android', device: string) => staffHttp.post<Record<string, never>>('/staff/push', { token, platform, device }),
  pushRemove: (token: string | null) => staffHttp.post<Record<string, never>>('/staff/push/remove', { token })
};
export interface StaffMe { staff_id: string; email: string; name: string; role: 'super_admin' | 'admin' | 'support' | 'growth'; /** every role of the person; what they see is the union */ roles?: string[]; aal: 'aal1' | 'aal2'; enrolled: boolean; expires_at: string }
