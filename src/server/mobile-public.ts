import { pageField } from '@almash/kit/track';
import 'server-only';
import { call, dbMessage } from '@/lib/db/repo';
import { randomToken, sha256hex } from '@/lib/crypto/enc';
import { ipHash } from '@/lib/server/session';
import { botLink } from '@/integrations/telegram';
import { searchItems } from '@/features/search/index-items';
import { dailyKey, publicSettings, unsubOk } from './public';
import { searchList } from './search-list';
import { queueEmail } from './mail';
import { chatContactWith, chatReadWith, chatSendWith } from './chat';
import { ApiRefusal, bad, str } from './mobile-core';
import { BOOKED, bookCall, callBlock, callSlots, changeCall, readCall } from './calls';
import { publicPage, publicShell } from './mobile-public-pages';
import type { Ext } from './mobile-ext';
import { askStatusUpdates } from './status-updates';
import { coinHits } from '@/lib/seo-grid/crypto';
import { unsentFromApp } from '@/server/unsent';

// Public pages for the app (no sign-in), built by the public-pages slice (REQ-094).
//   GET  /page/<site path>   the blocks of that page (same address grammar as the website)
//   GET  /public/shell       menu, footer links and the settings the chrome needs
//   GET  /public/search?q=   site search (the website's /search); /public/coins?q= the coin finder
//   POST /public/lead|status-updates|apply|call|call/change|play|telegram|track|unsubscribe|chat/read|chat/send   the website's forms, bot link, beacon and chat
// Forms rely on the per-address limit of the database functions and of the mobile API: the app has no Turnstile.
const VID = /^[A-Za-z0-9_-]{8,64}$/;
const vidOf = async (v: unknown) => (typeof v === 'string' && VID.test(v) ? v : await dailyKey());
const EMAIL = /^[^\s@]{1,100}@[^\s@]{1,150}$/;

export const publicRoutes: Ext = async (req, path, body) => {
  const route = `${req.method} /${path.join('/')}`;
  if (path[0] === 'page' && req.method === 'GET') {
    const segs = path.slice(1).map((x) => { try { return decodeURIComponent(x); } catch { return ''; } });
    if (segs.some((x) => !x || x.length > 120) || segs.length > 12) return { status: 'not_found', path: '/', title: 'Page not found', trail: [], blocks: [] };
    return publicPage(segs, new URL(req.url).searchParams);
  }
  switch (route) {
    case 'GET /public/shell': return publicShell();
    case 'POST /public/key': return { key: randomToken(32) };   // the app keeps this on the phone: its visitor id and its chat key
    case 'GET /public/search': {
      const q = (new URL(req.url).searchParams.get('q') ?? '').trim().slice(0, 80);
      if (q.length < 2) return { q, hits: [], limited: false };
      let hits = searchItems(await searchList(), q);
      const limited = !(await call<boolean>('search_log', { p_q: q, p_hits: hits.length, p_ip_key: await ipHash() }).catch(() => true));
      if (limited) hits = [];
      return { q, hits, limited };
    }
    case 'GET /public/coins': return { items: coinHits(new URL(req.url).searchParams.get('q')) };
    case 'POST /public/status-updates': {
      const email = str(body.email, 254).trim();
      if (!EMAIL.test(email)) throw bad('Enter a valid email address.');
      if (!await call<boolean>('rate_check', { p_key: `status-updates:${await ipHash()}`, p_limit: 10, p_window: '1 hour' }).catch(() => false)) throw bad('Too many tries. Try again in an hour.');
      return { message: await askStatusUpdates(email) };
    }
    case 'POST /public/lead': {
      const email = str(body.email, 254).trim();
      if (!EMAIL.test(email)) throw bad('Enter a valid email address.');
      const r = await call<{ lead_id: string; created: boolean; email: string }>('lead_capture', { p: {
        vid: await vidOf(body.vid), ip_key: await ipHash(), path: pageField(body.path, 500) || '/', email, name: str(body.name, 120), message: str(body.message, 2000),
        form: str(body.form, 40) || 'contact', consent_marketing: body.consent_marketing === true } });
      if (r.created) await queueEmail('lead_welcome', r.email, {}, `welcome:${r.lead_id}`);
      return { message: 'Thanks. A person will reply by email. For a faster answer, open the Telegram bot.' };
    }
    case 'POST /public/typed': { await unsentFromApp(body); return {}; }   // a contact typed and not sent yet
    case 'POST /public/apply': {
      const r = await call<{ created: boolean; title: string; email: string; name?: string }>('job_apply', { p: {
        ip_key: await ipHash(), slug: str(body.slug, 120), name: str(body.name, 120), email: str(body.email, 254), telegram: str(body.telegram, 64), link: str(body.link, 300), note: str(body.note, 3000) } });
      if (r.created) await queueEmail('job_application_received', r.email, { title: r.title });
      return { message: r.created ? 'Thanks. We have your application and will reply by email.' : 'We already have your application for this role.' };
    }
    // a call about the licence: the same rules and emails as on the website. `app`: no bot check here, so all bookings of the app together have a limit too
    case 'POST /public/call': {
      try {
        const r = await bookCall({ app: true, vid: await vidOf(body.vid), ip_key: await ipHash(), path: '/licensing', email: str(body.email, 254).trim(), name: str(body.name, 120), message: str(body.message, 2000), at: str(body.at, 40), tz: str(body.tz, 64), consent_marketing: body.consent_marketing === true });
        return 'refused' in r ? { message: r.refused, slots: (await callSlots()).slots } : { message: BOOKED, booked: true, slots: (await callSlots()).slots.filter((x) => Date.parse(x) !== Date.parse(str(body.at, 40))) };
      } catch (e) { return { message: dbMessage(e), slots: (await callSlots()).slots }; }
    }
    case 'POST /public/call/change': {
      const token = str(body.token, 80), cancel = body.cancel === true;
      try {
        const c = await changeCall(token, { cancel, at: str(body.at, 40) });
        if (!c) throw bad('This link is not valid. Open the newest email about your call.');
        return { message: cancel ? 'Cancelled. We confirm it by email.' : 'Moved. The new time is in your email.', call: await callBlock(c) };
      } catch (e) { if (e instanceof ApiRefusal) throw e; const c = await readCall(token); return { message: dbMessage(e), refused: true, ...(c ? { call: await callBlock(c) } : {}) }; }
    }
    case 'POST /public/play': {
      const email = str(body.email, 254).trim();
      if (!EMAIL.test(email)) throw bad('Enter a valid email address.');
      const r = await call<{ again: boolean; prize: string; detail: string | null; code: string; email: string }>('game_play', { p: {
        vid: await vidOf(body.vid), ip_key: await ipHash(), path: '/play', email, consent_marketing: body.consent_marketing === true } });
      if (!r.again) await queueEmail('game_prize', r.email, { prize: r.prize, detail: r.detail, code: r.code }, `prize:${r.code}`);
      return { again: r.again, prize: r.prize, code: r.code, message: `${r.again ? 'You already played. Your prize' : 'You won'}: ${r.prize}. We emailed the code too.` };
    }
    case 'POST /public/telegram': {
      // the website's /go/telegram: a one-time token ties the bot's /start to this visit
      const bot = (await publicSettings()).telegram_bot;
      if (!bot || !/^[A-Za-z0-9_]{5,32}$/.test(bot)) return { url: null };
      let token: string | undefined;
      try {
        const t = randomToken(18);
        if (await call<boolean>('tg_start_new', { p_vid: await vidOf(body.vid), p_path: pageField(body.from, 500) || '/', p_token: t })) token = t;
      } catch { /* the link still opens the bot */ }
      return { url: botLink(bot, token) };
    }
    case 'POST /public/track': {
      const kind = str(body.kind, 40);
      if (!kind) return {};
      await call('track', { p: { vid: body.declined === true ? await dailyKey() : await vidOf(body.vid), ip_key: await ipHash(), kind, path: pageField(body.path, 500) || '/', referrer: null, device: body.device === 'tablet' ? 'tablet' : 'phone', utm: {} } }).catch(() => undefined);
      return {};
    }
    case 'POST /public/unsubscribe': {
      const e = str(body.e, 254), t = str(body.t, 80);
      const ok = !!e && unsubOk(e, t);
      if (ok) await call('email_suppress', { p_address: e, p_reason: 'unsubscribe' });
      return { ok };
    }
    case 'POST /public/chat/read': {
      const key = str(body.key, 80);
      return chatReadWith(VID.test(key) && key.length >= 30 ? key : null, Math.max(0, Math.floor(Number(body.after) || 0)));
    }
    case 'POST /public/chat/contact': {
      const key = str(body.key, 80);
      if (key.length < 30 || !VID.test(key)) throw bad('Write your message first.');
      await chatContactWith(key, str(body.email, 254), str(body.telegram, 40));
      return chatReadWith(key, 0);
    }
    case 'POST /public/chat/send': {
      const key = str(body.key, 80);
      if (key.length < 30 || !VID.test(key)) throw bad('Write a message.');
      const text = str(body.body, 1000);
      if (!text.trim()) throw bad('Write a message.');
      await chatSendWith(key, sha256hex(key).slice(0, 32), text, str(body.path, 500) || '/');
      return chatReadWith(key, 0);
    }
    default: return undefined;
  }
};
