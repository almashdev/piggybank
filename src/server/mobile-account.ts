import 'server-only';
import { call } from '@/lib/db/repo';
import { signSid } from '@/lib/auth/cookie';
import { burnPasswordCheck, verifyPassword } from '@/lib/auth/password';
import { holderRecoveryCode } from '@/lib/auth/recovery';
import { randomToken, sha256hex } from '@/lib/crypto/enc';
import { env } from '@/lib/server/env';
import { ipHash } from '@/lib/server/session';
import { botLink } from '@/integrations/telegram';
import { addressFrom, sealAddress } from '@/features/card/address';
import { townsOf } from './address-towns';
import { details, type Req } from '@/features/concierge/request';
import { salesByMonth, type Inv } from '@/features/business/sales';
import { businessInvoicePdf } from './business-invoice';
import { statementCsv, statementPdf, type Statement } from '@/features/card/statement';
import { confirmMerge, finishEmailChange, finishPinReset, prove, proofNeed, proveFirst, Refusal, refuseMerge, removeEmail, removePassword, setPassword, startEmailChange, startPinReset } from './account-security';
import { accountOptions, clientSeen, hDo, hGet, issuerState, tgCode } from './account';
import { cardIssuer, ensureAddress, liveRate, pushIssuer } from './card';
import { cancelConcierge } from './concierge';
import type { DeleteState } from './deletion';
import { fileStore } from './files';
import { saveSupportPhoto, supportPhoto } from './support-photo';
import { queueEmail } from './mail';
import { publicSettings } from './public';
import { ApiRefusal, appSeen, bad, holder, obj, owner, savedSay, sentFile, str } from './mobile-core';
import { saveEvidence } from './evidence';
import { once } from './uploads';
import { ACT_OPS, ISSUER_OPS, MONTH, READ_OPS, UUID, YEAR, prims, referralStart, statementName } from './mobile-account-lib';
import type { Ext } from './mobile-ext';

// The customer portal in the app (apps/piggybank-native). Every route here does what the matching page or server action
// in src/app/account does, with the same database calls (ch_get and ch_do through hGet and hDo, or the named ch_ and cg_
// functions), so the database decides every rule: limits, tiers, the spending PIN, rate limits. Routes need the bearer
// token of a signed-in cardholder, except /auth/* (sign-in). Card numbers never pass through here: the reveal route
// returns the issuer's own secure page address and nothing else.
type Said = { ok?: boolean; error?: string; say?: string } | null | undefined;
const said = (r: Said) => { if (r && r.ok === false) throw new ApiRefusal('refused', r.error ?? r.say ?? 'That did not work.', 422); return { say: r?.say ?? 'Done.' }; };
/** The database asks for the PIN with code PB401; the app shows the same sentence the site does. */
const pinRefusal = (e: unknown): never => { if (e instanceof Refusal) throw new ApiRefusal('refused', e.message, e.need ? 403 : 400); if ((e as { code?: string }).code === 'PB401') throw new ApiRefusal('refused', 'Enter your 6-digit PIN to continue.', 403); throw e; };
const token = async (req: Request, sid: string) => { await appSeen(req, sid); return { token: signSid(env.cookieSecret(), sid), expires_in_days: 30 }; };
/** Runs a shared sign-in setting; its refusal keeps its words (a missing or wrong PIN or password answers 403). */
const secure = async (f: () => Promise<string>) => { try { return { say: await f() }; } catch (e) { return pinRefusal(e); } };
const b64 = (b: Uint8Array | string) => Buffer.from(b).toString('base64');

export const accountRoutes: Ext = async (req, path, body) => {
  if (path[0] === 'auth') return authRoutes(req, path.slice(1).join('/'), body);
  if (path[0] !== 'account') return undefined;
  const route = path.slice(1).join('/');
  if (req.method !== 'POST') return undefined;
  switch (route) {
    // ------------------------------------------------------------------ the card program (app.ch_get and app.ch_do)
    case 'read': {
      const h = await holder(req), op = str(body.op, 40);
      if (!READ_OPS.has(op)) throw bad('That is not available.');
      if (h.view_as && op === 'statement') throw new ApiRefusal('refused', 'Statements are closed in a read-only view.', 403);
      return hGet(h, op, prims(body.p));   // a view's transaction cannot write (app.ch_session)
    }
    case 'act': {
      const h = await owner(req), op = str(body.op, 40);
      if (!ACT_OPS.has(op)) throw bad('That action is not available.');
      try {
        const { current, ...p } = prims(body.p);
        if (op === 'pin_set') await proveFirst(h, { password: str(current, 200) });
        const r = said(await hDo<Said>(h, op, p));
        if (ISSUER_OPS.has(op)) await pushIssuer();
        return r;
      } catch (e) { return pinRefusal(e); }
    }
    case 'quote': {
      // the rate comes from the rate provider here, never from the app; the address is made first
      const h = await owner(req), asset = str(body.asset, 40), sym = asset.split('-')[0]?.toUpperCase() ?? '';
      if (!/^[a-z0-9]{2,10}-[a-z0-9]{2,12}$/.test(asset)) throw bad('Choose a coin and a network.');
      const rate = await liveRate(sym);
      if (!rate) throw new ApiRefusal('refused', 'We cannot get a rate for that coin right now. Try again in a minute, or pick another coin.', 503);
      try {
        if (!(await ensureAddress(h.id, asset))) throw new ApiRefusal('refused', 'Your account is being set up at the card issuer. This takes about a minute. Then ask for the quote again.', 503);
        // paying for Vault with crypto: the number the person picked is kept for them until the payment lands
        if (/^\d{1,3}$/.test(str(body.number, 3))) await hDo(h, 'vault_pref', { number: str(body.number, 3) });
        await hDo(h, 'quote_new', { asset, mode: str(body.mode, 20) || 'target_usd', amount: str(String(body.amount ?? ''), 40), purpose: str(body.purpose, 20) || 'topup', rate: String(rate.usd), rate_source: rate.source });
      } catch (e) { return pinRefusal(e); }
      return { say: 'Here is your quote. The rate is locked for 15 minutes.' };
    }
    case 'quote/confirm': { const h = await owner(req); await hDo(h, 'quote_confirm', { id: str(body.id, 40) }); return { say: 'Your deposit address is below. Send only the coin and network it names.' }; }
    case 'reveal': {
      // the PIN and the limits in the database, then the issuer's own secure page. The number never comes here.
      const h = await owner(req);
      let r: { ok: boolean; error?: string; card_ref?: string; seconds?: number; label?: string };
      try { r = await hDo(h, 'reveal', { card: str(body.card, 40), pin: str(body.pin, 12) }); } catch (e) { return pinRefusal(e); }
      if (!r.ok || !r.card_ref) throw new ApiRefusal('refused', r.error ?? 'That did not work.', 422);
      const a = await cardIssuer();
      if (!a) throw new ApiRefusal('refused', 'The card service is not connected right now.', 503);
      const s = await a.createSecureDisplaySession(r.card_ref, { userId: h.id, ttlSeconds: r.seconds ?? 60 });
      if (!s.url) throw new ApiRefusal('refused', 'The card issuer cannot show details here yet.', 503);
      return { url: s.url, seconds: r.seconds ?? 60, label: r.label ?? '' };
    }
    case 'recovery': {
      const h = await owner(req);
      let r: { ok: boolean; error?: string; codes?: string[]; name?: string };
      try { await proveFirst(h, { password: str(body.current, 200) }); r = await hDo(h, 'recovery_new', { pin: str(body.pin, 12) }); } catch (e) { return pinRefusal(e); }
      if (!r.ok || !r.codes) throw new ApiRefusal('refused', r.error ?? 'That did not work.', 422);
      return { codes: r.codes, name: r.name ?? '' };
    }
    case 'towns': await holder(req); return townsOf(str(body.country, 2)); // our own place list, by country: no address is asked for
    case 'physical': {
      // the address is sealed here (never stored open), then the database decides
      const h = await owner(req);
      const f: Record<string, string> = {};
      for (const [k, v] of Object.entries(obj(body))) if (typeof v === 'string' || typeof v === 'number') f[k] = String(v);
      const a = addressFrom(f);
      if ('error' in a) throw bad(a.error);
      try { return said(await hDo<Said>(h, 'physical_order', { country: a.country, address: sealAddress(env.keyEnc(), h.id, a), ...(f.number ? { number: Number(f.number) } : {}), ...(f.pin ? { pin: f.pin } : {}) })); } catch (e) { return pinRefusal(e); }
    }
    case 'confirm/get': {
      const h = await holder(req), t = str(body.t, 60);
      return /^[0-9a-f]{36}$/.test(t) ? call('ch_confirm_get', { p_sid: h.sid, p_token_hash: sha256hex(t) }).catch(() => null) : null;
    }
    case 'confirm/run': {
      const h = await owner(req), t = str(body.t, 60);
      if (!/^[0-9a-f]{36}$/.test(t)) throw bad('This link does not work. Start again in the bot.');
      try { const r = await call<Said>('ch_confirm_run', { p_sid: h.sid, p_token_hash: sha256hex(t), p_pin: str(body.pin, 12) }); if (r?.ok === false) throw new ApiRefusal('refused', r.error ?? r.say ?? 'That did not work.', 422); return { say: r?.say ?? 'Done. You can go back to Telegram.' }; } catch (e) { return pinRefusal(e); }
    }
    // ------------------------------------------------------------------ dispute evidence and statements (files)
    case 'evidence/add': {
      const h = await owner(req), id = str(body.id, 40), bytes = await sentFile(body, body.data);
      if (!UUID.test(id) || !bytes.length) throw bad('Choose a file to upload.');
      const label = str(body.label, 80) || str(body.name, 120).replace(/\.[^.]+$/, '');
      return { say: savedSay(await once(h.id, 'dispute-evidence', req, () => saveEvidence(h, id, bytes, label))) };
    }
    case 'evidence/file': {
      const h = await holder(req), id = str(body.id, 40);
      if (!UUID.test(id)) throw new ApiRefusal('not_found', 'That file was not found.', 404);
      const r = await call<{ key: string; type: string; label: string } | null>('ch_evidence_file', { p_sid: h.sid, p_id: id }).catch(() => null);
      const f = r ? await fileStore().get(r.key) : null;
      if (!r || !f) throw new ApiRefusal('not_found', 'That file was not found.', 404);
      return { name: `${r.label}.${r.key.split('.').pop()}`, type: f.contentType, data: b64(f.body) };
    }
    case 'statement': {
      const h = await owner(req), m = str(body.month, 7) || str(body.year, 4), fmt = body.format === 'pdf' ? 'pdf' : 'csv';
      if (!MONTH.test(m) && !YEAR.test(m)) throw bad('Choose a month as YYYY-MM, or a year.');
      const s = await hGet<Statement>(h, 'statement', YEAR.test(m) ? { year: m } : { month: `${m}-01` });
      return fmt === 'pdf' ? { name: statementName(m, 'pdf'), type: 'application/pdf', data: b64(await statementPdf(s)) } : { name: statementName(m, 'csv'), type: 'text/csv', text: statementCsv(s) };
    }
    // ------------------------------------------------------------------ support, deletion
    case 'referral': {
      const h = await holder(req);
      const [d, b, pub] = await Promise.all([hGet<{ code: string | null }>(h, 'refer'), hGet(h, 'leaderboard'), publicSettings()]);
      const start = referralStart(d.code);
      return { d: { ...d, code: d.code ?? '' }, b, link: pub.telegram_bot && start ? botLink(pub.telegram_bot, start) : '' };
    }
    case 'support/log': { const h = await holder(req); return call('ch_support', { p_sid: h.sid }); }
    case 'support/photo': {
      const h = await owner(req), bytes = await sentFile(body, body.data);
      if (!bytes.length) throw bad('Choose a photo.');
      return { say: savedSay(await once(h.id, 'support-photo', req, () => saveSupportPhoto(h, bytes, str(body.body, 4000)))) };
    }
    case 'support/file': {
      const h = await holder(req), id = str(body.id, 40);
      const f = UUID.test(id) ? await supportPhoto(h, id) : null;
      if (!f) throw new ApiRefusal('not_found', 'That photo was not found.', 404);
      return { type: f.contentType, data: b64(f.body) };
    }
    case 'delete': { const h = await owner(req); await call('ch_delete_request', { p_sid: h.sid }); return { say: 'We have your request to delete this account. You can stop it here until the day comes.' }; }
    case 'delete/state': { const h = await holder(req); return call<DeleteState>('ch_delete_state', { p_sid: h.sid }); }
    case 'delete/cancel': { const h = await owner(req); return { say: (await call<boolean>('ch_delete_cancel', { p_sid: h.sid })) ? 'Stopped. Your account stays open.' : 'There is no deletion to stop.' }; }
    // ------------------------------------------------------------------ concierge (cardholder side) and business
    case 'concierge': {
      const h = await holder(req);
      const [o, mine, st, pub] = await Promise.all([call<{ offers: unknown[] }>('concierge_offers'), call<unknown[]>('cg_my', { p_sid: h.sid }), call<{ on: boolean; mode: string }>('concierge_state'), publicSettings()]);
      return { offers: o.offers, mine, on: st.on, mode: st.mode, reviews_on: pub.reviews_on === true };
    }
    case 'concierge/act': {
      const h = await owner(req), a = str(body.action, 20), request = str(body.request, 40);
      if (a === 'request') await call('cg_request', { p_sid: h.sid, p_offer: str(body.offer, 40), p_note: str(body.note, 2000) });
      else if (a === 'cancel') await cancelConcierge(h.sid, request);
      else if (a === 'promo') await call('cg_promo_apply', { p_sid: h.sid, p_request: request, p_code: str(body.code, 20) });
      else if (a === 'review') await call('ch_review_save', { p_sid: h.sid, p_request: request, p_rating: Number(body.rating), p_body: str(body.body, 2000) });
      // test chain only: the database refuses it in live mode
      else if (a === 'fake_pay') await call('fake_pay', { p_sid: h.sid, p_request: request, p_amount: body.amount ? Number(body.amount) : null });
      else throw bad('That action is not available.');
      return { say: { request: 'Request sent. The business will answer with a price.', cancel: 'Cancelled.', promo: 'Code added. The discount is taken off when the business sends its price.', review: 'Thank you. A person reads every review before it is shown.', fake_pay: 'Test payment sent. It confirms over the next minutes.' }[a] };
    }
    case 'business': {
      const h = await holder(req);
      const [home, invoices] = await Promise.all([call<{ requests: Req[] }>('biz_home', { p_sid: h.sid }), call<Inv[]>('biz_invoices', { p_sid: h.sid })]);
      return { home: { ...home, requests: home.requests.map((r) => ({ ...r, details: details(r) })) }, invoices, sales: salesByMonth(invoices) };
    }
    case 'business/invoice': {
      const h = await holder(req), f = await businessInvoicePdf(h.sid, str(body.id, 40));
      if (!f) throw new ApiRefusal('not_found', 'That invoice was not found.', 404);
      return { name: f.name, type: 'application/pdf', data: b64(f.pdf) };
    }
    case 'business/act': {
      const h = await owner(req), a = str(body.action, 20);
      if (a === 'offer') await call('biz_offer_save', { p_sid: h.sid, p: { id: str(body.id, 40), business_id: str(body.business_id, 40), title: str(body.title, 100), summary: str(body.summary, 400), ...(typeof body.active === 'boolean' ? { active: body.active } : {}) } });
      else if (a === 'decline' || a === 'ask') await call('biz_answer', { p_sid: h.sid, p: { request: str(body.request, 40), kind: a, text: str(body.text, 600) } });
      else if (a === 'quote') {
        const [tok, network] = str(body.route, 40).split('/'), amount = Number(body.amount);
        if (amount > 1_000_000) throw bad('That price is above 1,000,000. Check the amount.');
        if (!Number.isFinite(amount)) throw bad('Enter an amount above zero.');
        const q = await call<{ email: string | null; pay_amount: string; token: string; network: string; offer: string; business_id?: string }>('biz_quote', { p_sid: h.sid, p_request: str(body.request, 40), p_amount: amount, p_token: tok, p_network: network });
        if (q.email) await queueEmail('concierge_quote', q.email, { offer: q.offer, amount: `${q.pay_amount} ${q.token}`, network: q.network }, undefined, q.business_id);
      } else throw bad('That action is not available.');
      return { say: a === 'decline' ? 'Declined.' : a === 'ask' ? 'Question sent. You get an email when it is answered.' : a === 'quote' ? 'Quote sent to the cardholder.' : 'Saved.' };
    }
    case 'invoice': {
      const h = await holder(req), id = str(body.id, 40);
      const i = UUID.test(id) ? await call('ch_invoice', { p_sid: h.sid, p_id: id }) : null;
      if (!i) throw new ApiRefusal('not_found', 'That invoice was not found.', 404);
      return i;
    }
    // ------------------------------------------------------------------ sign-in settings (the site's settings page)
    case 'settings': {
      const h = await holder(req), o = await accountOptions();
      return { email: h.email, has_password: h.has_password, telegram: h.telegram, options: { password: o.password, telegram: o.telegram && !!o.bot }, view_as: h.view_as, proof: h.view_as ? null : (await proofNeed(h)).need };
    }
    case 'pin-reset/start': { const h = await owner(req); return secure(() => startPinReset(h)); }
    case 'pin-reset/finish': { const h = await owner(req); return secure(() => finishPinReset(h, { token: str(body.token, 80), code: str(body.code, 40), pin: str(body.new_pin, 6) })); }
    case 'settings/act': {
      // the person proves who they are: body.pin, or body.current when there is a password and no PIN (settings.proof says which)
      const h = await owner(req), a = str(body.action, 20), proof = { pin: str(body.pin, 6), password: str(body.current, 200) };
      if (a === 'email') return secure(() => startEmailChange(h, str(body.email, 254), proof));
      if (a === 'password') return secure(() => setPassword(h, str(body.password, 200), str(body.confirm, 200), proof));
      if (a === 'email_remove') return secure(() => removeEmail(h, str(body.email, 254), proof));
      if (a === 'password_remove') return secure(() => removePassword(h, proof));
      if (a === 'merge') { let code: string | undefined; const said = await secure(async () => { const r = await confirmMerge(h, str(body.id, 40), str(body.code, 10), proof); code = r.code; return r.say; }); return { ...said, ...(code ? { code } : {}) }; }
      if (a === 'merge_no') return secure(() => refuseMerge(h, str(body.id, 40)));
      if (a === 'tg_unlink') return secure(async () => { if (h.email) await prove(h, proof); await call('ch_tg_unlink', { p_sid: h.sid }); return 'Telegram disconnected.'; });
      if (a === 'tg_link') {
        const o = await accountOptions(), t = randomToken(24);
        if (!o.telegram || !o.bot) throw new ApiRefusal('refused', 'Telegram is not available right now.', 503);
        await secure(async () => { await prove(h, proof); await call('ch_tg_link_start', { p_sid: h.sid, p_token_hash: sha256hex(t) }); return ''; });
        return { url: botLink(o.bot, `link_${t}`) };
      }
      throw bad('That action is not available.');
    }
    default: return undefined;
  }
};

// ---------------------------------------------------------------------- sign-in (no token yet)
const SENT_NO = 'That email and password do not match. You can always sign in with the email link.';
async function authRoutes(req: Request, route: string, body: Record<string, unknown>): Promise<unknown | undefined> {
  switch (route) {
    case 'options': { const [o, st] = await Promise.all([accountOptions(), issuerState()]); return { open: st.mode !== 'off', password: o.password, telegram: o.telegram && !!o.bot }; }
    case 'password': {
      const pw = str(body.password, 200);
      const r = await call<{ error?: string; id?: string | null; password_hash?: string }>('ch_pw_start', { p_email: str(body.email, 254), p_ip_key: await ipHash() });
      if (r.error === 'rate_limited') throw new ApiRefusal('rate', 'Too many tries. Wait an hour, or use the email link.', 429);
      if (r.error) throw new ApiRefusal('refused', 'Password sign-in is not available right now. Use the email link.', 503);
      // an unknown address costs the same time as a known one, and gets the same answer
      if (!r.id || !r.password_hash) { await burnPasswordCheck(pw); throw new ApiRefusal('refused', SENT_NO, 401); }
      const sid = await call<string | null>('ch_pw_finish', { p_id: r.id, p_ok: await verifyPassword(pw, r.password_hash) });
      if (!sid) throw new ApiRefusal('refused', SENT_NO, 401);
      return token(req, sid);
    }
    case 'email': {
      // the two links of an address change (the site's /account/email): the one that confirms the new address, and the one
      // the old address got to stop it. No sign-in: each is used once.
      const good = (v: string) => /^[A-Za-z0-9_-]{20,80}$/.test(v), stop = str(body.stop, 80), t = str(body.token, 80);
      if (good(stop)) {
        const r = await call<{ ok: boolean }>('ch_email_change_stop', { p_cancel_hash: sha256hex(stop) }).catch(() => ({ ok: false }));
        if (!r.ok) throw new ApiRefusal('refused', 'That link has run out or was used already.', 400);
        return { say: 'Stopped. Your email address stays as it is.' };
      }
      const r = good(t) ? await finishEmailChange(t).catch(() => ({ ok: false, waiting: false })) : { ok: false, waiting: false };
      if (!r.ok) throw new ApiRefusal('refused', 'That link has run out or was used already. Ask for a new one in Settings.', 400);
      return { say: r.waiting ? 'Your new address is confirmed. The change starts after a waiting time, and your old address can stop it until then.' : 'Your new address is confirmed. Sign in again with it.', waiting: !!r.waiting };
    }
    case 'recover': {
      // who: the email, Telegram name or account name the codes were saved with
      const code = holderRecoveryCode(str(body.code, 40));
      if (!code) throw bad('Check the recovery code. It looks like ab12c-34de5-67f89-0ab12.');
      const sid = await call<string | null>('ch_recovery_sign_in', { p_code_hash: sha256hex(code), p_ip_key: await ipHash(), p_who: str(body.who, 254) }).catch(() => null);
      if (!sid) throw new ApiRefusal('refused', 'That account and code do not match. Each code works once.', 401);
      return token(req, sid);
    }
    case 'tg/start': {
      // the app keeps the secret (the site keeps it in a cookie); the code on screen is derived from it
      const o = await accountOptions(), t = randomToken(24), secret = randomToken(32), c = await clientSeen(true);
      if (!o.telegram || !o.bot) throw new ApiRefusal('refused', 'Telegram sign-in is not available right now. Use the email link.', 503);
      try { await call('ch_tg_login_start', { p_token_hash: sha256hex(t), p_browser_hash: sha256hex(secret), p_code: tgCode(secret), p_ip_key: await ipHash(), p_device: c.device, p_place: c.place }); } catch { throw new ApiRefusal('rate', 'Telegram sign-in is not available right now. Use the email link.', 429); }
      return { url: botLink(o.bot, `login_${t}`), code: tgCode(secret), secret };
    }
    case 'tg/finish': {
      const secret = str(body.secret, 80);
      if (!/^[A-Za-z0-9_-]{30,80}$/.test(secret)) throw new ApiRefusal('refused', 'This sign-in has run out. Start again.', 400);
      const sid = await call<string | null>('ch_tg_login_finish', { p_browser_hash: sha256hex(secret) });
      if (!sid) throw new ApiRefusal('refused', 'Not confirmed yet. Open the bot, press Start, tap your number, then press Continue.', 400);
      return token(req, sid);
    }
    default: return undefined;
  }
}
