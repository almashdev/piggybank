import 'server-only';
export { ApiRefusal, API_VERSION, MIN_BUILD } from './mobile-core';
import { call, dbMessage } from '@/lib/db/repo';
import { readSid, signSid } from '@/lib/auth/cookie';
import { randomToken, sha256hex } from '@/lib/crypto/enc';
import { env } from '@/lib/server/env';
import { readBody } from '@/lib/server/body';
import { ipHash } from '@/lib/server/session';
import { deviceHash, hGet, issuerState } from './account';
import { evidenceLimits } from './public';
import { powChallenge, powOk } from '@/lib/auth/pow';
import { ApiRefusal, API_VERSION, MIN_BUILD, appSeen, bad, holder, obj, str } from './mobile-core';
import { extensions } from './mobile-ext';
import { VOICE_BODY } from './mobile-voice';
import { rateKey, STORE_LINKS } from './mobile-limits';
import { queueEmail } from './mail';

// The mobile API for the PiggyBank app (apps/piggybank-native). One catch-all route. The bearer token is the same signed
// session id the browser cookie holds (HMAC, no JWT, so there is no algorithm to confuse), valid 30 days, revoked on
// sign-out. Every call is rate limited: per signed-in session, else per address (mobile-limits.ts). Answers are { ok: true, data } or { ok: false, code, error }.
const bearerSid = (req: Request): string | null => { const m = /^Bearer ([\x21-\x7e]{36,200})$/.exec(req.headers.get('authorization') ?? ''); return m ? readSid(env.cookieSecret(), m[1]) : null; };
export async function handle(req: Request, path: string[]): Promise<{ status: number; body: unknown }> {
  try {
    const build = Number(req.headers.get('x-pb-build') ?? '0');
    if (build < MIN_BUILD) throw new ApiRefusal('update_app', 'Please update the PiggyBank app.', 426);
    const route = `${req.method} /${path.join('/')}`;
    // a phone with a token we signed has its own allowance: many phones share one address behind a mobile carrier or an office
    const limit = rateKey(route, bearerSid(req), await ipHash());
    const okRate = await call<boolean>('rate_check', { p_key: limit.key, p_limit: limit.max, p_window: '1 minute' }).catch(() => false);
    if (!okRate) throw new ApiRefusal('rate', 'Too many tries. Wait a minute.', 429);
    // a file comes in a form, from a signed-in person only: 66 MB covers the largest video of the standard setting. An older app
    // version sends it as text: 45 MB.
    const type = req.headers.get('content-type') ?? '', form = req.method === 'POST' && /^multipart\/form-data\b/i.test(type);
    if (form && !bearerSid(req)) throw new ApiRefusal('auth', 'Sign in again.', 401);
    const raw = req.method === 'POST' ? await readBody(req, route === 'POST /voice' ? VOICE_BODY : (form ? 66 : 45) * 1048576).catch(() => Buffer.alloc(0)) : Buffer.alloc(0);
    if (!raw) throw new ApiRefusal('refused', 'That file is too large.', 413);
    let sent: unknown = null;
    try { sent = form ? Object.fromEntries(await new Response(new Uint8Array(raw), { headers: { 'content-type': type } }).formData()) : JSON.parse(raw.toString('utf8')); } catch { sent = null; }
    const body = obj(sent);
    const url = new URL(req.url);
    let data: unknown;
    switch (route) {
      case 'GET /meta': data = { evidence: await evidenceLimits(), version: API_VERSION, min_build: MIN_BUILD, site: env.origin(), help: `${env.origin()}/contact`, privacy: `${env.origin()}/legal/privacy`, terms: `${env.origin()}/legal/terms`, delete_account: `${env.origin()}/account/settings`,
        store: STORE_LINKS(process.env.IOS_APP_STORE_ID), test: await issuerState().then((s) => s.mode === 'fake').catch(() => false) }; break;
      case 'GET /auth/challenge': data = powChallenge(env.cookieSecret()); break;
      case 'POST /auth/link': {
        // same answer for every address, so nobody learns who has an account
        const token = randomToken(32), nonce = str(body.nonce, 100), solution = str(body.solution, 32);
        // the bot check (GET /auth/challenge); a build from before it sends no nonce and shares a small hourly limit
        if (nonce) {
          const fresh = powOk(env.cookieSecret(), nonce, solution) && await call<boolean>('rate_check', { p_key: `pow:${sha256hex(nonce).slice(0, 32)}`, p_limit: 1, p_window: '5 minutes' }).catch(() => false);
          if (!fresh) throw new ApiRefusal('refused', 'That took too long. Try again.', 400);
        }
        const r = await call<{ send: boolean; email?: string; error?: string }>('ch_login_start', { p_email: str(body.email, 254), p_token_hash: sha256hex(token), p_ip_key: await ipHash(), p_via: nonce ? 'app' : 'app_old', p_known: deviceHash(req.headers.get('x-pb-install')) });
        if (r.error === 'busy_old') throw new ApiRefusal('update_app', 'Please update the PiggyBank app, or sign in on the website.', 426);
        if (r.error) throw new ApiRefusal('rate', 'We are very busy right now. Try again in a few minutes.', 503);
        if (r.send && r.email) { await queueEmail('cardholder_magic_link', r.email, { link: `${env.origin()}/account/verify?t=${token}` }); }
        data = { sent: true }; break;
      }
      case 'POST /auth/exchange': {
        const t = str(body.token, 80);
        if (!/^[A-Za-z0-9_-]{20,80}$/.test(t)) throw new ApiRefusal('refused', 'That link does not work. Ask for a new one.', 400);
        const sid = await call<string | null>('ch_login_finish', { p_token_hash: sha256hex(t) });
        if (!sid) throw new ApiRefusal('refused', 'That link does not work. Ask for a new one.', 400);
        await appSeen(req, sid);
        data = { token: signSid(env.cookieSecret(), sid), expires_in_days: 30 }; break;
      }
      case 'POST /auth/sign-out': { const h = await holder(req); const phone = str(body.push_token, 400);
        // the phone that signs out stops getting this person's alerts, before the session ends
        if (phone) await call('ch_native_push_remove', { p_sid: h.sid, p_token: phone }).catch(() => undefined);
        await call('ch_sign_out', { p_sid: h.sid }); data = {}; break; }
      case 'GET /me': { const h = await holder(req); data = { id: h.id, email: h.email, terms_ok: h.terms_ok, has_telegram: h.telegram, read_only: h.view_as, deletion_requested: h.deletion_requested }; break; }
      case 'GET /card': {
        // the app's card screen (shape kept for builds in the stores); the full view is GET /home
        const h = await holder(req);
        const d = h.view_as ? null : await hGet<{ balance_cents: number; cards: Array<{ id: string; status: string; last4: string | null }> }>(h, 'home');
        const c = d?.cards.find((x) => x.status === 'active' || x.status === 'frozen') ?? null;
        data = { card: c && d ? { ref: c.id, status: c.status === 'frozen' ? 'frozen' : 'active', last4: c.last4 ?? undefined, balance: (d.balance_cents / 100).toFixed(2), currency: 'USD' } : null, routes: [], as_of: new Date().toISOString(), stale: false, reason: h.view_as ? 'view_as' : c ? null : 'none' };
        break;
      }
      case 'GET /home': { const h = await holder(req); data = h.view_as ? null : await hGet(h, 'home'); break; }
      case 'GET /updates': { const h = await holder(req); const n = await call<{ unread: number; rows: unknown[] }>('ch_notices', { p_sid: h.sid, p_limit: 30 }); if (url.searchParams.get('mark_read') === '1' && n.unread && !h.view_as) await call('ch_notices_read', { p_sid: h.sid }); data = n; break; }
      case 'GET /notifications': { const h = await holder(req); data = await call('ch_notify_get', { p_sid: h.sid }); break; }
      case 'POST /notifications': { const h = await holder(req); if (h.view_as) throw new ApiRefusal('refused', 'This is a read-only view.', 403); await call('ch_notify_set', { p_sid: h.sid, p: { frequency: str(body.frequency, 10), quiet_from: str(String(body.quiet_from ?? ''), 2), quiet_to: str(String(body.quiet_to ?? ''), 2), prefs: obj(body.prefs) } }); data = {}; break; }
      case 'POST /terms/ack': { const h = await holder(req); await call('ch_terms_accept', { p_sid: h.sid }); data = {}; break; }
      case 'POST /support': { const h = await holder(req); await call('ch_support_send', { p_sid: h.sid, p_body: str(body.body, 4000) }); data = {}; break; }
      case 'POST /push': { const h = await holder(req); const pl = str(body.platform, 10); if (pl !== 'ios' && pl !== 'android') throw bad('Unknown platform.'); await call('ch_native_push_put', { p_sid: h.sid, p_token: str(body.token, 400), p_platform: pl, p_device: str(body.device, 80) }); data = {}; break; }
      case 'POST /push/remove': { const h = await holder(req); await call('ch_native_push_remove', { p_sid: h.sid, p_token: str(body.token, 400) || null }); data = {}; break; }
      case 'POST /push/test': { const h = await holder(req); if (h.view_as) throw new ApiRefusal('refused', 'This is a read-only view.', 403); data = { n: await call<number>('ch_native_push_test', { p_sid: h.sid }) }; break; }
      default: {
        const hit = await extensions(req, path, body);
        if (hit === undefined) throw new ApiRefusal('not_found', 'That does not exist.', 404);
        data = hit;
      }
    }
    return { status: 200, body: { ok: true, data } };
  } catch (e) {
    if (e instanceof ApiRefusal) return { status: e.status, body: { ok: false, code: e.code, error: e.message } };
    return { status: 422, body: { ok: false, code: 'refused', error: dbMessage(e) } };
  }
}
