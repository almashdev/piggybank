import * as SecureStore from 'expo-secure-store';
import Constants from 'expo-constants';
import { createClient } from '@almash/kit/native-app/api-core';
import { getStaffToken } from './session';

// Two small clients for the Admin and investor slice. The Admin one carries the staff token and reaches the endpoints in
// src/server/mobile-admin.ts that hold logic the door does not (ledger tables, referral keys, uploads). The investor one
// carries the investor session token, kept in the Keychain or Keystore like the others, and kept apart from the team's.
const extra = (Constants.expoConfig?.extra ?? {}) as { apiBase?: string; build?: number };
const base = extra.apiBase ?? 'https://piggybank.cards/api/m/v1';
const build = extra.build ?? 1;
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };

export const adminApi = createClient(base, build, 'x-pb-build', getStaffToken);

const IKEY = 'piggybank.investor';
let cached: string | null | undefined;
export async function getInvestorToken(): Promise<string | null> { if (cached === undefined) cached = await SecureStore.getItemAsync(IKEY, opts); return cached; }
export async function setInvestorToken(t: string | null): Promise<void> { cached = t; if (t) await SecureStore.setItemAsync(IKEY, t, opts); else await SecureStore.deleteItemAsync(IKEY, opts); }
export const investorApi = createClient(base, build, 'x-pb-build', getInvestorToken);
/** The public client for a partner's private page: no token, the link is the key. */
export const openApi = createClient(base, build, 'x-pb-build', async () => null);
