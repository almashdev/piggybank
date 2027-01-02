import 'server-only';
import { after } from 'next/server';
import { createSignDocs } from '@almash/kit/src/sign-docs/server.ts';
import { crossSiteWriteRefused } from '@almash/kit/src/security/request-guard.ts';
import { call } from '@/lib/db/repo';
import { env } from '@/lib/server/env';
import { getSession, type Session } from '@/lib/server/session';
import { SIGN_TZ } from '@/features/documents/words';
import { fileStore } from './files';
import { queueEmail } from './mail';

// Any PDF, filled in and signed by one or more people (kit sign-docs, migration 0142). The database holds every rule and the evidence.
// Texts written here with {{fields}} stay with esign.ts.
const WORDED = new Set(['P0001', '42501', '22023']);
export const signDocs = createSignDocs<Pick<Session, 'sid'>>({
  door: (s, kind, name, p) => call('door', { p_sid: s.sid, p_call: kind, p_name: name, p }),
  // this site's rate check calls its limit p_limit
  rpc: (fn, { p_max, ...args }) => call(fn, { ...args, p_limit: p_max ?? args.p_limit }),
  store: fileStore,
  mail: (m) => queueEmail(m.code, m.to, m.vars, m.dedupe),
  isRefusal: (e) => WORDED.has((e as { code?: string } | null)?.code ?? ''),
  origin: () => env.origin(),
  crossSite: (req) => crossSiteWriteRefused(req.method, `https://${req.headers.get('x-forwarded-host') ?? req.headers.get('host') ?? new URL(req.url).host}${new URL(req.url).pathname}`, req.headers.get('origin'), req.headers.get('sec-fetch-site'), []),
  clientIp: (h) => h.get('cf-connecting-ip'),
  get salt() { return env.ipSalt(); },
  timeZone: SIGN_TZ,
  base: '/staff/documents',
  later: (work) => after(work)
});
/** The team member of a request with the second step done, or null. */
export async function signStaff(): Promise<Session | null> { const s = await getSession(); return s?.aal === 'aal2' ? s : null; }
