'use server';
import { getSession, read } from '@/lib/server/session';

/** The signed-in person looked at these alerts, or at this page: their own alerts about it are seen on every device (migration 0096).
 *  Returns how many became seen; a failure marks none and never stops a page. */
export async function seeAlerts(ids: string[], path: string): Promise<number> {
  const s = await getSession();
  if (s?.aal !== 'aal2' || s.role === 'growth') return 0;
  return read<number>('staff', 'alert_opened', { ids: ids.filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 200), path: String(path).slice(0, 400) }).catch(() => 0);
}
