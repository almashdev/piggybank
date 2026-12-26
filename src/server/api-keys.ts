import 'server-only';
import { randomToken, sha256hex } from '@/lib/crypto/enc';

/** A new API key for a licensee, from the website or the app: made here, shown once, and only its hash is stored. */
export async function makeApiKey(save: (p: Record<string, unknown>) => Promise<unknown>, business: string, label: string): Promise<string> {
  const prefix = `pbk_${randomToken(12).toLowerCase().replace(/[^a-z0-9]/g, '').padEnd(8, '0').slice(0, 8)}`, key = `${prefix}_${randomToken(32)}`;
  await save({ business_id: business, prefix, key_hash: sha256hex(key), label });
  return key;
}
