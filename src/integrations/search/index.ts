import 'server-only';
import { runGscSyncNow, type GscConfig } from '@almash/kit/src/seo/gsc-google.ts';
import { ORIGIN } from '@/lib/site';

// Google Search Console (kit runGscSync over fetch). IndexNow stays in src/server/jobs.ts (0005).
export const gscConfig = (): GscConfig => ({
  keys: process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET ? { id: process.env.GOOGLE_CLIENT_ID, secret: process.env.GOOGLE_CLIENT_SECRET } : null,
  origin: ORIGIN, callbackUrl: `${ORIGIN}/admin/seo/callback`, inspectRoom: 40
});

export const gscSync = (db: { begin(): Promise<{ due: boolean }>; finish(p: Record<string, unknown>): Promise<unknown> }): ReturnType<typeof runGscSyncNow> => runGscSyncNow(gscConfig(), db);
