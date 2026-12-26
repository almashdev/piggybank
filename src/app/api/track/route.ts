import { pageField } from '@almash/kit/track';
import { cookies } from 'next/headers';
import { call } from '@/lib/db/repo';
import { isBot, deviceOf, MAX_BEACON_BYTES } from '@almash/kit/src/track/shared.ts';
import { clientErrorKind, withPart } from '@almash/kit/src/client-error/index.ts';
import { maskPersonal } from '@almash/kit/src/db/friendly.ts';
import { isAppReport } from '@/lib/client-error/app-report';
import { env } from '@/lib/server/env';
import { MAX_PUBLIC_BODY, readBody } from '@/lib/server/body';
import { ipHash } from '@/lib/server/session';
import { dailyKey, visitorId } from '@/server/public';
import { visitFrom } from '@/server/live-map';
import { visitorCountry } from '@/features/growth/country';

// The first-party beacon. Bots are dropped; the answer is always 204 so the page never waits on it.
export async function POST(req: Request) {
  const done = new Response(null, { status: 204, headers: { 'cache-control': 'no-store' } });
  try {
    const ua = req.headers.get('user-agent');
    const raw = (await readBody(req, MAX_PUBLIC_BODY))?.toString('utf8');
    if (!raw || raw.length > MAX_BEACON_BYTES) return done;
    const b = JSON.parse(raw) as { kind?: unknown; path?: unknown; referrer?: unknown; utm?: unknown; detail?: unknown };
    // our Android app sends its errors with the name of its web library, which the bot list also holds
    if (isBot(ua) && !isAppReport(b)) return done;
    if (typeof b.kind !== 'string' || typeof b.path !== 'string') return done;
    // A real crash of the site's own code in a browser (migration 0042): a path of the site only, at most 300 characters, the
    // message without addresses or numbers, and at most 10 an hour from one address (the database counts, by the salted hash).
    if (b.kind === 'client_error') {
      const message = typeof (b as { message?: unknown }).message === 'string' ? (b as { message: string }).message : '';
      const stack = typeof (b as { stack?: unknown }).stack === 'string' ? (b as { stack: string }).stack : null;
      const path = pageField(b.path, 500)!;
      if (path.length <= 300 && /^\/[A-Za-z0-9._~%/@+=,:;!$&*()-]*$/.test(path) && clientErrorKind({ message, stack, filename: typeof (b as { filename?: unknown }).filename === 'string' ? (b as { filename: string }).filename : null, origin: env.origin() }) === 'crash')
        await call('site_error_log', { p: { kind: 'crash', path, message: withPart(maskPersonal(message).slice(0, 300), stack, env.origin()), ip_key: await ipHash() } });
      return done;
    }
    const declined = (await cookies()).get('pb_c')?.value === 'no';
    const vid = (declined ? null : await visitorId()) ?? (await dailyKey());
    // still on the page, or leaving it: only the live map is told
    if (b.kind === 'beat' || b.kind === 'end') { await visitFrom(req.headers, { event: b.kind, path: pageField(b.path, 500), visitor: vid }); return done; }
    const utm = b.utm && typeof b.utm === 'object' ? Object.fromEntries(Object.entries(b.utm as Record<string, unknown>).filter(([k, v]) => /^utm_[a-z]{2,10}$/.test(k) && typeof v === 'string').slice(0, 5).map(([k, v]) => [k, String(v).slice(0, 80)])) : {};
    const kept = await call<boolean>('track', { p: {
      vid, ip_key: await ipHash(), kind: b.kind.slice(0, 40), path: pageField(b.path, 500),
      referrer: pageField(b.referrer) ?? null, device: deviceOf(ua), country: visitorCountry(req.headers), utm } });
    // the map follows only what the counter took: it holds one address to 240 a minute
    if (kept && /^(page|fees)_view$/.test(b.kind)) await visitFrom(req.headers, { event: 'page', path: pageField(b.path, 500), visitor: vid, referrer: pageField(b.referrer), utm });
  } catch { /* never an error to the browser */ }
  return done;
}
