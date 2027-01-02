'use server';
import { revalidatePath } from 'next/cache';
import { dbMessage } from '@/lib/db/repo';
import { write } from '@/lib/server/session';
import { greetingForm } from '@almash/kit/greetings/model';
import { makeApiKey } from '../api-keys';
import { sendCampaignTest } from '../mail';
import type { ActState } from './portal';

const fail = (e: unknown): ActState => { if ((e as { digest?: string }).digest?.startsWith('NEXT_REDIRECT')) throw e; return { error: dbMessage(e) }; };

/** Send a campaign to the person who presses the button, and to nobody else: the database gives the address. */
export async function testCampaign(_: ActState, fd: FormData): Promise<ActState> {
  try {
    const say = await sendCampaignTest(String(fd.get('id') ?? ''), (name, p) => write('staff', name, p));
    revalidatePath(String(fd.get('path') ?? '').startsWith('/admin') ? '/admin/campaigns' : '/staff/growth');
    return { ok: say };
  } catch (e) { return fail(e); }
}
/** The holiday greetings: the switch and the points, the countries that may get points, or one holiday. The database checks the Admin and the words. */
export async function saveGreeting(fd: FormData): Promise<ActState> {
  try {
    const r = await write<{ say: string }>('admin', 'greeting_save', fd.has('countries') ? { countries: String(fd.get('countries')) } : greetingForm(fd));
    revalidatePath('/admin/campaigns');
    return { ok: r.say };
  } catch (e) { return fail(e); }
}
/** A new API key for a licensee: made here, shown once, and only its hash is stored. */
export async function createApiKey(_: ActState, fd: FormData): Promise<ActState> {
  let key: string;
  try { key = await makeApiKey((p) => write('admin', 'api_key_add', p), String(fd.get('business_id') ?? ''), String(fd.get('label') ?? '')); } catch (e) { return fail(e); }
  revalidatePath('/admin/licensing');
  return { ok: 'Key made. Copy it now and pass it on yourself; it is shown once:', secret: key };
}
