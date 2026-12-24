'use server';
import { revalidatePath } from 'next/cache';
import { dbMessage } from '@/lib/db/repo';
import { read } from '@/lib/server/session';
import { setUpBot } from '../bot';
import type { ActState } from './portal';

/** Admin: write the bot's commands, description, menu button and update address to Telegram now. */
export async function setUpBotAction(): Promise<ActState> {
  try {
    await read('admin', 'tg_groups');   // the door says who may; nothing else is read from it here
    const r = await setUpBot();
    revalidatePath('/admin/telegram');
    return r.ok ? { ok: r.say } : { error: r.say };
  } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith('NEXT_REDIRECT')) throw e;
    return { error: dbMessage(e) };
  }
}
