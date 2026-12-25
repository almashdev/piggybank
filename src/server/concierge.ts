import 'server-only';
import { call, DbError } from '@/lib/db/repo';

/** Cancel a concierge request of this person. Nothing was cancelled (already closed, paid, or not theirs): that is what they read. */
export async function cancelConcierge(sid: string, request: string): Promise<void> {
  if (!(await call<boolean>('cg_cancel', { p_sid: sid, p_request: request }))) throw new DbError('That request is not open any more.', '22023');
}
