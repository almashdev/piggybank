import * as SecureStore from 'expo-secure-store';
import * as LocalAuthentication from 'expo-local-authentication';
import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { createClient } from '@almash/kit/native-app/api-core';
import { createApi } from './api';

// The token lives in the Keychain or Keystore only (never AsyncStorage), readable only while the phone is unlocked.
const KEY = 'piggybank.token';
const LOCK = 'piggybank.biometric';
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
let cached: string | null | undefined;
export async function getToken(): Promise<string | null> { if (cached === undefined) cached = await SecureStore.getItemAsync(KEY, opts); return cached; }
export async function setToken(t: string | null): Promise<void> { cached = t; if (t) await SecureStore.setItemAsync(KEY, t, opts); else await SecureStore.deleteItemAsync(KEY, opts); }

const extra = (Constants.expoConfig?.extra ?? {}) as { apiBase?: string; build?: number };
export const api = createApi(extra.apiBase ?? 'https://piggybank.cards/api/m/v1', extra.build ?? 1, getToken);
export const platform: 'ios' | 'android' = Platform.OS === 'android' ? 'android' : 'ios';

/** Face ID or fingerprint unlock, when the member turned it on in Settings. */
export const biometricOn = async () => (await SecureStore.getItemAsync(LOCK)) === '1';
export async function setBiometric(on: boolean): Promise<boolean> {
  if (on) {
    const ok = (await LocalAuthentication.hasHardwareAsync()) && (await LocalAuthentication.isEnrolledAsync());
    if (!ok) return false;
    const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Turn on unlock for PiggyBank' });
    if (!r.success) return false;
  }
  await SecureStore.setItemAsync(LOCK, on ? '1' : '0');
  return true;
}
export async function unlock(): Promise<boolean> {
  if (!(await biometricOn())) return true;
  const r = await LocalAuthentication.authenticateAsync({ promptMessage: 'Unlock PiggyBank', fallbackLabel: 'Use passcode' });
  return r.success;
}

// Generic client for every screen added for site parity (customer token), and the staff client (staff token, kept apart).
export const http = createClient(extra.apiBase ?? 'https://piggybank.cards/api/m/v1', extra.build ?? 1, 'x-pb-build', getToken);
const SKEY = 'piggybank.staff';
let staffCached: string | null | undefined;
export async function getStaffToken(): Promise<string | null> { if (staffCached === undefined) staffCached = await SecureStore.getItemAsync(SKEY, opts); return staffCached; }
export async function setStaffToken(t: string | null): Promise<void> { staffCached = t; if (t) await SecureStore.setItemAsync(SKEY, t, opts); else await SecureStore.deleteItemAsync(SKEY, opts); }
const staffHttp = createClient(extra.apiBase ?? 'https://piggybank.cards/api/m/v1', extra.build ?? 1, 'x-pb-build', getStaffToken);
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
  signOut: () => staffHttp.post<Record<string, never>>('/staff/sign-out', {}),
  pushRegister: (token: string, platform: 'ios' | 'android', device: string) => staffHttp.post<Record<string, never>>('/staff/push', { token, platform, device }),
  pushRemove: (token: string | null) => staffHttp.post<Record<string, never>>('/staff/push/remove', { token })
};
export interface StaffMe { staff_id: string; email: string; name: string; role: 'super_admin' | 'admin' | 'support'; aal: 'aal1' | 'aal2'; enrolled: boolean; expires_at: string }
