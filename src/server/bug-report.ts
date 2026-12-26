import 'server-only';
import { createBugReportRoute } from '@almash/kit/bug-report/route';
import { call, dbMessage } from '@/lib/db/repo';
import { SCHEMA_MARKER } from '@/lib/schema-marker';
import { env } from '@/lib/server/env';
import { fileStore } from './files';

// Report a bug (0054, kit bug-report), one route behind the website's button and the app's form: a report with its pictures, a
// picture ahead of its report, and a report whose pictures are there already. `staff` says who asks (the cookie or the app's token),
// after the second step. The pictures are private, under bug-reports/<report>/; the database checks the person and the report again.
export interface Reporter { id: string; sid: string }
export const bugReportRoute = (staff: () => Promise<Reporter | null>) => createBugReportRoute<Reporter>({
  staff, origin: env.origin(), portals: ['staff'], schema: SCHEMA_MARKER, rpc: call,
  room: (who) => call<boolean>('rate_check', { p_key: `bug-shot:${who.id}`, p_limit: 60, p_window: '1 hour' }),
  put: (path, bytes, mime) => fileStore().put(path, bytes, mime),
  drop: (path) => fileStore().delete(path),
  create: async (who, report) => {
    try {
      const r = await call<{ number: string }>('staff_call', { p_sid: who.sid, p_fn: 'bug_report_create', p: { ...report, portal: 'staff' } });
      return { ok: true, number: r.number };
    } catch (e) {
      const m = (e as { code?: string }).code === '54000' ? (e as Error).message : dbMessage(e);   // 54000: twenty reports in a day
      if (m === dbMessage(null)) throw e;   // a fault, not a refusal: worth another try
      return { ok: false, message: m };
    }
  }
});

type Shot = { path: string; mime: string };
/** One picture of a report, for its reporter or an Admin: the database decides who may read the report. */
export async function bugPicture(sid: string, id: string, n: number): Promise<{ body: Uint8Array; type: string } | null> {
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) || !Number.isInteger(n) || n < 0 || n > 5) return null;
  const b = await call<{ screenshots?: Shot[] } | null>('staff_call', { p_sid: sid, p_fn: 'bug_reports_read', p: { id } }).catch(() => null);
  const shot = b?.screenshots?.[n], got = shot && /^bug-reports\//.test(shot.path) ? await fileStore().get(shot.path) : null;
  return shot && got ? { body: got.body, type: ['image/png', 'image/jpeg', 'image/webp'].includes(shot.mime) ? shot.mime : 'application/octet-stream' } : null;
}
