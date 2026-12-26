import { getRandomBytes } from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import * as SecureStore from 'expo-secure-store';
import { fresh } from './kept';
import { pages } from './session';
import { clearShared } from './share';
import { viewing } from './view';
import { fromHex, seal, toHex, unseal, type Copy } from './seal';

// The last good copy of the home, cards, payments, top-ups and updates, so the app opens at once and still shows something
// without a signal. The files are sealed (src/seal.ts) with a key that lives only in the Keychain or Keystore of this phone.
// A copy lasts seven days. Sign-out deletes the files and the key. Card numbers and PINs are never in these answers, so they are never in a copy.
const KEY = 'piggybank.copy';
const opts: SecureStore.SecureStoreOptions = { keychainAccessible: SecureStore.WHEN_UNLOCKED_THIS_DEVICE_ONLY };
let key: Uint8Array | null = null;
let era = 0;   // moves at sign-out, so an answer that arrives late is not kept for the next person
async function theKey(make: boolean): Promise<Uint8Array | null> {
  if (key) return key;
  const have = await SecureStore.getItemAsync(KEY, opts);
  if (have && /^[0-9a-f]{64}$/.test(have)) return (key = fromHex(have));
  if (!make) return null;
  const k = getRandomBytes(32);
  await SecureStore.setItemAsync(KEY, toHex(k), opts);
  return (key = k);
}
const dir = () => new Directory(Paths.document, 'copy');
const file = (name: string) => new File(dir(), `${name}.bin`);
/** Once, when the app starts: copies over seven days old go, also those nobody opens again. */
export function sweep(): void {
  try { const d = dir(); if (d.exists) for (const f of d.list()) if (f instanceof File && !fresh(new Date(f.modificationTime ?? 0).toISOString())) f.delete(); } catch { /* tried again at the next start */ }
}
export const copyEra = () => era;
/** A read-only view begins or ends: an answer still on its way is not kept, and a file made in it goes. */
export function turnCopies(): void { era++; clearShared(); }
export async function remember(name: string, data: unknown, from = era): Promise<void> {
  try {
    const k = await theKey(true);
    if (!k || from !== era || viewing()) return;
    const d = dir(); if (!d.exists) d.create({ intermediates: true });
    const f = file(name); if (!f.exists) f.create();
    f.writeSync(seal(k, getRandomBytes(12), name, { at: new Date().toISOString(), data }));
  } catch { /* no copy is kept: the app still works online */ }
}
export async function recall<T>(name: string): Promise<{ at: string; data: T } | null> {
  if (viewing()) return null;
  try { const k = await theKey(false); const f = file(name); if (!k || !f.exists) return null; const c = unseal(k, name, await f.bytes()) as Copy & { data: T } | null; if (c && !fresh(c.at)) { f.delete(); return null; } return c; } catch { return null; }
}
export async function forget(): Promise<void> {
  era++; key = null; clearShared();
  try { const d = dir(); if (d.exists) d.delete(); } catch { /* the key below makes any file left unreadable */ }
  await pages?.forget();
  await SecureStore.deleteItemAsync(KEY, opts).catch(() => undefined);
}
