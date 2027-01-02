import 'server-only';
import { changeRows, type AgentOverview } from '@almash/kit/agents';
import { call } from '@/lib/db/repo';
import { burnPasswordCheck, verifyPassword } from '@/lib/auth/password';
import { readSid, signSid } from '@/lib/auth/cookie';
import { acceptedStep, newSecret, otpauthUri } from '@almash/kit/src/auth/totp.ts';
import { hashRecovery, newRecoveryCodes } from '@/lib/auth/recovery';
import { open, seal } from '@/lib/crypto/enc';
import { env } from '@/lib/server/env';
import { ipHash } from '@/lib/server/session';
import type { Session } from '@/lib/server/session';
import { clausesFor } from '@/content/staff-agreement';
import { guidesFor, learn } from '@/features/learn/server';
import { ApiRefusal, bad, obj, savedSay, sentFile, str } from './mobile-core';
import { saveSocialFile, type MediaRules } from './social-file';
import { once } from './uploads';
import type { Ext } from './mobile-ext';
import { fileStore } from './files';
import { bugPicture, bugReportRoute } from './bug-report';
import { sendTelegramQueue } from './jobs';
import { queueEmail, sendCampaignTest } from './mail';
import { sendLead } from './lead-email';
import { teamCall, type Call } from './calls';
import { signDocsRoute } from './mobile-sign-docs';
import { calendarFile } from './calendar';
import { CARE_DAYS, holidaysBetween, torontoToday } from '@/features/growth/holidays';
import { clearSharedReads } from '@almash/kit/src/db/index.ts';

// Staff and Admin in the app. The bearer token is the same signed staff session id the browser cookie holds
// (the database session decides expiry). Sign-in is the site's own two steps: password, then the authenticator
// code or a recovery code. Everything after that goes through the one database door (read and do), exactly as the site's pages
// do, so the database checks the role on every call; this file only checks that the second step is done.
const GENERIC = 'That email and password do not match, or the account is locked. Try again in 15 minutes if it keeps failing.';
const LOCKED = 'Too many wrong codes. The second step is locked for a while. Try again later.';
const sealTotp = (secret: string, staffId: string) => seal(env.keyEnc(), secret, `totp:${staffId}`).toString('base64');
const openTotp = (b64: string, staffId: string) => open(env.keyEnc(), Buffer.from(b64, 'base64'), `totp:${staffId}`).toString();
const token = (sid: string) => signSid(env.cookieSecret(), sid);

/** The private files the app can ask for, and the read of the database that checks each one. */
const STAFF_FILES: Partial<Record<string, string>> = { evidence: 'card_evidence_file', social: 'social_media_file', photo: 'support_photo', sent: 'inbox_file', more: 'social_media_more' };

async function sess(req: Request, needSecond = true): Promise<Session> {
  const m = /^Bearer ([\x21-\x7e]{36,200})$/.exec(req.headers.get('authorization') ?? '');
  const sid = m ? readSid(env.cookieSecret(), m[1]) : null;
  const s = sid ? await call<Session | null>('session_get', { p_sid: sid }) : null;
  if (!s) throw new ApiRefusal('auth', 'Sign in again.', 401);
  if (needSecond && s.aal !== 'aal2') throw new ApiRefusal('auth', 'Finish the second step.', 401);
  return s;
}
/** The person of the team behind a call, after the second step; null for anybody else. */
export const staffMember = async (req: Request): Promise<string | null> => (await sess(req).catch((e: unknown) => { if (e instanceof ApiRefusal) return null; throw e; }))?.staff_id ?? null;
const me = (s: Session) => ({ staff_id: s.staff_id, email: s.email, name: s.name, role: s.role, roles: s.roles, aal: s.aal, enrolled: s.enrolled, expires_at: s.expires_at });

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
        const r = await call<{ ok: boolean; error?: string }>('recovery_use', { p_sid: s.sid, p_code_hash: hashRecovery(raw) });
        if (!r.ok) throw new ApiRefusal('refused', r.error === 'locked' ? LOCKED : 'That recovery code is not valid or was already used.', 400);
        return { me: me(await sess(req)) };
      }
      const m = await call<{ secret_enc: string | null } | null>('totp_material', { p_sid: s.sid });
      const step = m?.secret_enc ? acceptedStep(openTotp(m.secret_enc, s.staff_id), raw) : null;
      if (step === null) {
        const f = await call<{ ended: boolean }>('totp_fail', { p_sid: s.sid });
        throw new ApiRefusal(f.ended ? 'auth' : 'refused', f.ended ? 'Too many wrong codes. Sign in again.' : 'That code is not right. Try the newest code from your app.', f.ended ? 401 : 400);
      }
      const r = await call<{ ok: boolean; error?: string }>('totp_pass', { p_sid: s.sid, p_step: step, p_recovery_hashes: null });
      if (!r.ok) throw new ApiRefusal('refused', r.error === 'reused' ? 'That code was already used. Wait for the next one.' : r.error === 'locked' ? LOCKED : 'Could not confirm. Try again.', 400);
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
      if (!r.ok) throw bad(r.error === 'reused' ? 'That code was already used. Wait for the next one.' : r.error === 'locked' ? LOCKED : 'Could not confirm. Try again.');
      return { codes };
    }
    case 'GET /me': return me(await sess(req));
    // PDFs to sign (src/server/mobile-sign-docs.ts), for every role of the team: the database decides which documents.
    case 'POST /documents': case 'POST /documents/people': case 'POST /documents/new': case 'POST /documents/open': case 'POST /documents/page': case 'POST /documents/act': case 'POST /documents/file':
      return signDocsRoute(await sess(req), path[2] ?? '', body);
    case 'POST /sign-out': { const s = await sess(req, false); await call('signout', { p_sid: s.sid }); return {}; }
    // The one door. tier is staff | admin | super; the database checks the role again for every call.
    case 'POST /read':
    case 'POST /do': {
      const s = await sess(req);
      const tier = str(body.tier, 8);
      if (tier !== 'staff' && tier !== 'admin' && tier !== 'super') throw bad('Unknown tier.');
      const name = str(body.name, 80);
      // a PDF to sign has its own routes below: its file is checked and its emails are sent there
      if (name === 'lead_email' || name === 'licence_call' || /^sign_doc_/.test(name) || !/^[a-z0-9_]+$/.test(name)) throw bad('Unknown name.');
      const out = await call('door', { p_sid: s.sid, p_call: `${tier}_${route === 'POST /read' ? 'read' : 'do'}`, p_name: name, p: obj(body.p) });
      if (route === 'POST /do') clearSharedReads();
      // the Agents screen gets its changes in words: the page and the app use the same ones
      if (route === 'POST /read' && name === 'agents') { const d = out as AgentOverview; return { ...d, changes: d.admin ? changeRows(d) : [] }; }
      // the growth desk's holidays come from the site's calendar, not from the database
      if (route === 'POST /read' && name === 'growth' && obj(body.p).view === 'campaigns') return { ...obj(out), ahead: holidaysBetween(torontoToday(), 90).map((h) => ({ name: h.name, on: h.on })), care: CARE_DAYS };
      return out;
    }
    // View an account (Admin): the person's own pages, read only. The database makes that session read only, ends it by itself and
    // writes down who looked; the app leaves it with the door's view_as_exit.
    case 'POST /view-as': {
      const s = await sess(req), id = str(body.id, 40);
      if (!/^[0-9a-f-]{36}$/.test(id)) throw bad('That cardholder was not found.');
      const r = await call<{ sid: string }>('door', { p_sid: s.sid, p_call: 'admin_do', p_name: 'view_as_start', p: { id } });
      return { token: signSid(env.cookieSecret(), r.sid) };
    }
    // My passkeys: the list, and taking one off within ten minutes of a second step (POST /second-factor again). The database checks that.
    case 'POST /passkeys': return call('staff_passkeys', { p_sid: (await sess(req)).sid });
    case 'POST /passkeys/remove': return call('staff_passkey_remove', { p_sid: (await sess(req)).sid, p_id: str(body.id, 1400) });
    // A campaign's test email, to the person who asks and nobody else.
    case 'POST /growth/campaign-test': {
      const s = await sess(req);
      return { say: await sendCampaignTest(str(body.id, 40), (name, p) => call('door', { p_sid: s.sid, p_call: 'staff_do', p_name: name, p })) };
    }
    // Phone alerts for the team: the signed-in staff member's phone (the Firebase token) is registered, or taken off at sign-out.
    case 'POST /push': {
      const s = await sess(req); const pl = str(body.platform, 10);
      if (pl !== 'ios' && pl !== 'android') throw bad('Unknown platform.');
      await call('staff_native_push_put', { p_staff: s.staff_id, p_token: str(body.token, 400), p_platform: pl, p_device: str(body.device, 80) });
      return {};
    }
    case 'POST /push/remove': { const s = await sess(req, false); await call('staff_native_push_remove', { p_staff: s.staff_id, p_token: str(body.token, 400) || null }); return {}; }
    // ---- Pieces the site's pages build on the server without a door name (the app's team screens use these).
    // The staff agreement's clauses live in site code, not in the database.
    case 'GET /agreement/clauses': {
      const s = await sess(req);
      const a = await call<{ engagement: 'employee' | 'contractor' }>('door', { p_sid: s.sid, p_call: 'staff_read', p_name: 'agreement', p: {} });
      return { clauses: clausesFor(a.engagement) };
    }
    // A door write with the side effects the site's form action adds: the bot sends a Telegram reply now, and a cardholder reply is emailed.
    case 'POST /act': {
      const s = await sess(req);
      const name = str(body.name, 80);
      if (name !== 'inbox_reply' && name !== 'cardholder_reply') throw bad('Unknown name.');
      const out = await call<{ email?: string; body?: string } | null>('door', { p_sid: s.sid, p_call: 'staff_do', p_name: name, p: obj(body.p) });
      if (name === 'inbox_reply') await sendTelegramQueue(5).catch(() => 0);
      if (name === 'cardholder_reply' && out?.email) await queueEmail('cardholder_support_reply', out.email, { body: out.body });
      return out ?? {};
    }
    // An email to a lead: made here in the brand's look, exactly as on the lead's page. The database checks the role and the lead.
    case 'POST /lead-email': {
      const s = await sess(req);
      const r = await sendLead(s.name, str(body.id, 40), { subject: str(body.subject, 300), body: str(body.body, 20_100) }, (p) => call('door', { p_sid: s.sid, p_call: 'staff_do', p_name: 'lead_email', p }));
      if (!r.ok) throw bad(r.message);
      return {};
    }
    // a call about the licence: moved or cancelled, and the guest hears it by email, as on the lead's page
    case 'POST /call': {
      const s = await sess(req);
      return { say: await teamCall((p) => call<Call>('door', { p_sid: s.sid, p_call: 'staff_do', p_name: 'licence_call', p }), { id: str(body.id, 40), at: str(body.at, 20), cancel: body.cancel === true }) };
    }
    // Guides and the academy (kit learn): the session says who.
    case 'GET /learn/guides': { const s = await sess(req); return guidesFor(s.sid, s.role); }
    case 'GET /learn/home': return learn.home((await sess(req)).sid);
    case 'GET /learn/gate': return learn.gate((await sess(req)).sid);
    case 'POST /learn/section': return learn.section((await sess(req)).sid, str(body.slug, 61));
    case 'POST /learn/attempt': {
      const answers = Array.isArray(body.answers) ? body.answers.filter((n): n is number => Number.isInteger(n) && n >= 0 && n < 10) : [];
      if (!answers.length || answers.length > 200) throw bad('Answer every question, then send your answers.');
      return learn.attempt((await sess(req)).sid, str(body.slug, 61), answers);
    }
    case 'POST /learn/seen': return learn.seen((await sess(req)).sid, str(body.lesson, 40));
    // Report a bug: the website's route, with this session in place of the cookie. A picture comes ahead of its report.
    case 'POST /bug-report': {
      const s = await sess(req), form = new FormData();
      for (const [k, v] of Object.entries(body)) if (typeof v === 'string' || v instanceof File) form.append(k, v);
      const h = new Headers(req.headers);
      h.delete('content-type'); h.delete('content-length');
      const r = await bugReportRoute(async () => ({ id: s.staff_id, sid: s.sid }))(new Request(req.url, { method: 'POST', headers: h, body: form }));
      const j = obj(await r.json());
      if (j.ok !== true) throw new ApiRefusal(r.status === 429 ? 'rate' : 'refused', str(j.message, 300) || 'The report was not sent.', r.status);
      return j.data;
    }
    // The bug reports: everyone reads their own, an Admin reads and triages all. The database decides.
    case 'POST /bug-reports': {
      const s = await sess(req), id = str(body.id, 40);
      const r = obj(await call('staff_call', { p_sid: s.sid, p_fn: 'bug_reports_read', p: id ? { id } : {} }));
      if (id && s.role !== 'admin' && s.role !== 'super_admin') delete r.admin_notes;   // the notes are for Admins, as on the website
      return r;
    }
    case 'POST /bug-reports/save': return call('staff_call', { p_sid: (await sess(req)).sid, p_fn: 'bug_report_update', p: { id: str(body.id, 40), status: str(body.status, 20), note: str(body.note, 8000), fixed_in: str(body.fixed_in, 40) } });
    // A private file (a dispute's evidence, a social post's image or video, a photo a cardholder sent, a file sent to the bot) as base64:
    // the team sees it after the same permission check.
    case 'POST /file': {
      const s = await sess(req);
      const kind = str(body.kind, 10), id = str(body.id, 40);
      if (kind === 'bug') {
        const f = await bugPicture(s.sid, id, Number(body.n));
        if (!f) throw new ApiRefusal('not_found', 'That file was not found.', 404);
        return { type: f.type, name: 'picture', base64: Buffer.from(f.body).toString('base64') };
      }
      if (kind === 'townhall' || kind === 'interview') {   // for the phone's own calendar
        const c = await calendarFile((tier, name) => call('door', { p_sid: s.sid, p_call: `${tier}_read`, p_name: name, p: {} }), kind, id);
        if (!c) throw new ApiRefusal('not_found', 'That was moved or cancelled. Pull down to load the page again.', 404);
        return { type: 'text/calendar', name: c.name, base64: Buffer.from(c.body).toString('base64') };
      }
      const name = Object.hasOwn(STAFF_FILES, kind) ? STAFF_FILES[kind] : undefined;
      if (!name || !/^[0-9a-f-]{36}$/.test(id)) throw bad('That file was not found.');
      const r = await call<{ key: string; label?: string; title?: string } | null>('door', { p_sid: s.sid, p_call: 'staff_read', p_name: name, p: kind === 'more' ? { media: id } : { id } });
      const f = r ? await fileStore().get(r.key) : null;
      if (!r || !f) throw new ApiRefusal('not_found', 'That file was not found.', 404);
      return { type: f.contentType, name: `${r.label ?? r.title ?? 'file'}.${r.key.split('.').pop()}`, base64: Buffer.from(f.body).toString('base64') };
    }
    // Add or take off a social post's image or video: the same checks as the site's /staff/social/media route.
    case 'POST /social/media': {
      const s = await sess(req);
      const id = str(body.id, 40);
      if (!/^[0-9a-f-]{36}$/.test(id)) throw bad('Choose a file to upload.');
      const door = <T,>(name: string, p: Record<string, unknown>, kind: 'read' | 'do') => call<T>('door', { p_sid: s.sid, p_call: `staff_${kind}`, p_name: name, p });
      const more = body.more === '1';   // another file of the same post: added after the first one, or taken off by its own id
      if (body.remove === true) {
        const r = await door<{ old_key: string | null }>(more ? 'social_media_drop' : 'social_media_clear', more ? { media: id } : { id }, 'do');
        if (r.old_key) await fileStore().delete(r.old_key).catch(() => undefined);
        return { done: 'File removed.' };
      }
      const rules = await door<MediaRules>('social_media_rules', {}, 'read');
      const bytes = await sentFile(body, body.base64);
      if (!bytes.length) throw bad('Choose a file to upload.');
      return { done: savedSay(await once(`staff:${s.staff_id}`, 'social-media', req, () => saveSocialFile((kind, name, p = {}) => door(name, p, kind), rules, id, bytes, more, { pick: body.pick, place: body.place }))) };
    }
    default: throw new ApiRefusal('not_found', 'That does not exist.', 404);
  }
};
