import 'server-only';
import { call } from '@/lib/db/repo';
import { forEachRow } from '@/lib/each';
import { fileStore } from './files';
import { queueEmail } from './mail';

export interface DeleteState { asked_at: string | null; due_at: string | null; days: number; blockers: string[]; points: number }

/** The deletion job. The database closes an account on its day (or gives staff a to-do when money or a case is open) and
 *  says which ones are ready: the last email leaves first, on the next run the stored files go, then every personal field. */
export async function deleteAccounts(): Promise<{ closed: number; mailed: number; erased: number }> {
  const { closed } = await call<{ closed: number }>('deletion_tick');
  const due = await call<Array<{ id: string; email: string | null; mailed: boolean; keys: string[] }>>('deletion_due');
  let mailed = 0, erased = 0;
  // one account that cannot finish today never stops the ones behind it; the job still says that it failed
  await forEachRow(due, async (d) => {
    if (!d.mailed && d.email) { await queueEmail('account_deletion_done', d.email, {}, `deldone:${d.id}`); mailed++; return; }
    // a file that cannot be deleted stops this account here: the row that names the file must not go first
    for (const k of d.keys) await fileStore().delete(k);
    if (await call<boolean>('deletion_erase', { p_id: d.id })) erased++;
  });
  return { closed, mailed, erased };
}
