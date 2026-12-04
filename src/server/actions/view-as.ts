'use server';
import { redirect } from 'next/navigation';
import { write } from '@/lib/server/session';
import { clearHolderCookie, getHolder, setHolderCookie } from '../account';

// "View as": an Admin opens one cardholder's account pages, read only. The database makes the session read only (its
// transaction cannot write) and audits the start; card data is never loaded in it. ported from carmacars s/view-as.ts.
export async function viewAsStartAction(fd: FormData): Promise<void> {
  const r = await write<{ sid: string }>('admin', 'view_as_start', { id: String(fd.get('id') ?? '') });
  await setHolderCookie(r.sid, 4 * 3600, false);
  redirect('/account');
}
export async function viewAsExitAction(): Promise<void> {
  const h = await getHolder();
  await clearHolderCookie();
  if (!h?.view_as) redirect('/staff/cardholders');
  await write('staff', 'view_as_exit', { sid: h.sid });
  redirect(`/staff/cardholders/${h.id}`);
}
