import 'server-only';
import { call } from '@/lib/db/repo';
import { burnPasswordCheck, verifyPassword } from '@/lib/auth/password';
import { readSid, signSid } from '@/lib/auth/cookie';
import { acceptedStep, newSecret, otpauthUri } from '@almash/kit/src/auth/totp.ts';
import { hashRecovery, newRecoveryCodes } from '@/lib/auth/recovery';
import { open, seal } from '@/lib/crypto/enc';
import { env } from '@/lib/server/env';
import { ipHash } from '@/lib/server/session';
import type { Session } from '@/lib/server/session';
import { ApiRefusal, bad, str, obj } from './mobile-core';
import type { Ext } from './mobile-ext';

// Staff and Admin in the app. The bearer token is the same signed staff session id the browser cookie holds
// (the database session decides expiry). Sign-in is the site's own two steps: password, then the authenticator
// code or a recovery code. Everything after that goes through the one database door (read and do), exactly as the site's pages
// do, so the database checks the role on every call; this file only checks that the second step is done.
const GENERIC = 'That email and password do not match, or the account is locked. Try again in 15 minutes if it keeps failing.';
const sealTotp = (secret: string, staffId: string) => seal(env.keyEnc(), secret, `totp:${staffId}`).toString('base64');
const openTotp = (b64: string, staffId: string) => open(env.keyEnc(), Buffer.from(b64, 'base64'), `totp:${staffId}`).toString();
const token = (sid: string) => signSid(env.cookieSecret(), sid);

async function sess(req: Request, needSecond = true): Promise<Session> {
  const m = /^Bearer ([\x21-\x7e]{36,200})$/.exec(req.headers.get('authorization') ?? '');
  const sid = m ? readSid(env.cookieSecret(), m[1]) : null;
  const s = sid ? await call<Session | null>('session_get', { p_sid: sid }) : null;
  if (!s) throw new ApiRefusal('auth', 'Sign in again.', 401);
  if (needSecond && s.aal !== 'aal2') throw new ApiRefusal('auth', 'Finish the second step.', 401);
  return s;
}
const me = (s: Session) => ({ staff_id: s.staff_id, email: s.email, name: s.name, role: s.role, aal: s.aal, enrolled: s.enrolled, expires_at: s.expires_at });

export const staffRoutes: Ext = async (req, path, body) => {
  if (path[0] !== 'staff') return undefined;
  const route = `${req.method} /${path.slice(1).join('/')}`;
  switch (route) {
    case 'POST /sign-in': {
      const email = str(body.email, 200).trim().toLowerCase(); const pw = str(body.password, 200);
      if (!email || !pw) throw bad('Enter your email and password.');
      const ip = await ipHash();
      const start = await call<{ error?: string; staff_id: string | null; password_hash?: string }>('signin_start', { p_email: email, p_ip_hash: ip });
      if (start.error === 'rate_limited') throw new ApiRefusal('rate', 'Too many attempts from this connection. Try again within the hour.', 429);
      if (!start.staff_id || !start.password_hash) { await burnPasswordCheck(pw); throw new ApiRefusal('refused', GENERIC, 400); }
      const good = await verifyPassword(pw, start.password_hash);
      const r = await call<{ ok: boolean; sid?: string }>('signin_finish', { p_staff: start.staff_id, p_ok: good, p_ip_hash: ip, p_user_agent: str(req.headers.get('user-agent') ?? '', 300) });
      if (!r.ok || !r.sid) throw new ApiRefusal('refused', GENERIC, 400);
      const s = await call<Session | null>('session_get', { p_sid: r.sid });
      return { token: token(r.sid), me: s ? me(s) : null };
    }
    case 'POST /second-factor': {
      const s = await sess(req, false);
      const raw = str(body.code, 40).trim();
      if (/[a-z]/i.test(raw)) {
        const r = await call<{ ok: boolean }>('recovery_use', { p_sid: s.sid, p_code_hash: hashRecovery(raw) });
        if (!r.ok) throw new ApiRefusal('refused', 'That recovery code is not valid or was already used.', 400);
        return { me: me(await sess(req)) };
      }
      const m = await call<{ secret_enc: string | null } | null>('totp_material', { p_sid: s.sid });
      const step = m?.secret_enc ? acceptedStep(openTotp(m.secret_enc, s.staff_id), raw) : null;
      if (step === null) {
        const f = await call<{ ended: boolean }>('totp_fail', { p_sid: s.sid });
        throw new ApiRefusal(f.ended ? 'auth' : 'refused', f.ended ? 'Too many wrong codes. Sign in again.' : 'That code is not right. Try the newest code from your app.', f.ended ? 401 : 400);
      }
      const r = await call<{ ok: boolean; error?: string }>('totp_pass', { p_sid: s.sid, p_step: step, p_recovery_hashes: null });
      if (!r.ok) throw new ApiRefusal('refused', r.error === 'reused' ? 'That code was already used. Wait for the next one.' : 'Could not confirm. Try again.', 400);
      return { me: me(await sess(req)) };
    }
    case 'POST /enrol/start': {
      const s = await sess(req, false);
      if (s.enrolled) throw bad('Your authenticator is already set up.');
      const secret = newSecret();
      if (!(await call<boolean>('totp_enrol_secret', { p_sid: s.sid, p_secret_enc: sealTotp(secret, s.staff_id) }))) throw bad('Could not start the setup. Sign in again.');
      return { secret, uri: otpauthUri(secret, s.email, 'PiggyBank') };
    }
    case 'POST /enrol/confirm': {
      const s = await sess(req, false);
      const m = await call<{ secret_enc: string | null } | null>('totp_material', { p_sid: s.sid });
      const step = m?.secret_enc ? acceptedStep(openTotp(m.secret_enc, s.staff_id), str(body.code, 12)) : null;
      if (step === null) throw bad('That code is not right. Check the time on your phone and try the newest code.');
      const codes = newRecoveryCodes();
      const r = await call<{ ok: boolean; error?: string }>('totp_pass', { p_sid: s.sid, p_step: step, p_recovery_hashes: codes.map(hashRecovery) });
      if (!r.ok) throw bad(r.error === 'reused' ? 'That code was already used. Wait for the next one.' : 'Could not confirm. Try again.');
      return { codes };
    }
    case 'GET /me': return me(await sess(req));
    case 'POST /sign-out': { const s = await sess(req, false); await call('signout', { p_sid: s.sid }); return {}; }
    // The one door. tier is staff | admin | super; the database checks the role again for every call.
    case 'POST /read':
    case 'POST /do': {
      const s = await sess(req);
      const tier = str(body.tier, 8);
      if (tier !== 'staff' && tier !== 'admin' && tier !== 'super') throw bad('Unknown tier.');
      const name = str(body.name, 80);
      if (!/^[a-z0-9_]+$/.test(name)) throw bad('Unknown name.');
      return call('door', { p_sid: s.sid, p_call: `${tier}_${route === 'POST /read' ? 'read' : 'do'}`, p_name: name, p: obj(body.p) });
    }
    default: throw new ApiRefusal('not_found', 'That does not exist.', 404);
  }
};
