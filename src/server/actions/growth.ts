'use server';
import { revalidatePath } from 'next/cache';
import { dbMessage } from '@/lib/db/repo';
import { write } from '@/lib/server/session';
import { randomToken, sha256hex } from '@/lib/crypto/enc';
import { queueEmail } from '../mail';
import type { ActState } from './portal';

const fail = (e: unknown): ActState => { if ((e as { digest?: string }).digest?.startsWith('NEXT_REDIRECT')) throw e; return { error: dbMessage(e) }; };

/** Send a campaign to the person who presses the button, and to nobody else: the database gives the address. */
export async function testCampaign(_: ActState, fd: FormData): Promise<ActState> {
  try {
    const r = await write<{ to: string; vars: Record<string, string> }>('staff', 'growth_campaign_test', { id: String(fd.get('id') ?? '') });
    await queueEmail('campaign_test', r.to, r.vars);
    revalidatePath(String(fd.get('path') ?? '').startsWith('/admin') ? '/admin/campaigns' : '/staff/growth');
    return { ok: `Test queued to ${r.to}. It arrives within a minute.` };
  } catch (e) { return fail(e); }
}
/** A new API key for a licensee: made here, shown once, and only its hash is stored. */
export async function createApiKey(_: ActState, fd: FormData): Promise<ActState> {
  const prefix = `pbk_${randomToken(12).toLowerCase().replace(/[^a-z0-9]/g, '').padEnd(8, '0').slice(0, 8)}`, key = `${prefix}_${randomToken(32)}`;
  try { await write('admin', 'api_key_add', { business_id: String(fd.get('business_id') ?? ''), prefix, key_hash: sha256hex(key), label: String(fd.get('label') ?? '') }); } catch (e) { return fail(e); }
  revalidatePath('/admin/licensing');
  return { ok: 'Key made. Copy it now and pass it on yourself; it is shown once:', secret: key };
}
