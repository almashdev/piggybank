import 'server-only';
import { call, dbMessage } from '@/lib/db/repo';
import { readSid } from '@/lib/auth/cookie';
import { hashPassword, newSetupPassword } from '@/lib/auth/password';
import { randomToken, sha256hex } from '@/lib/crypto/enc';
import { env } from '@/lib/server/env';
import { ipHash } from '@/lib/server/session';
import type { Session } from '@/lib/server/session';
import { VIEWS } from '@almash/kit/ledger';
import { parseAdminChange, scenesText, type AcademyAdminData } from '@almash/kit/src/learn/index.ts';
import { adminRead, investorLibrary, investorMe, investorNoticesRead, newToken, sha256Hex, adminArchive, adminSaveDocument, adminSaveInvestor, adminSendLink, investorEmail, downloadName, validLink, type InvestorDeps } from '@almash/kit/src/investor/index.ts';
import { signFileUrl } from '@almash/kit/src/storage/links.ts';
import { openAddress } from '@/features/card/address';
import { learn } from '@/features/learn/server';
import { deckNews } from '@/content/deck-news';
import catalogue from '../../emails/catalogue.json';
import { publishMonth } from './attestation';
import { fileStore } from './files';
import { planInterview, stopInterview } from './interviews';
import { ledgerAsk, ledgerCsvOf, ledgerName, ledgerPdfOf, ledgerRows } from './ledger-file';
import { makeApiKey } from './api-keys';
import { billFile, saveBill } from './bills';
import { sendToSign, signedFile } from './esign';
import { fieldsOf } from '@/features/portal/doc-fields';
import { deck } from '@/content/deck';
import { LIBRARY, READING } from '@/content/investor-library';
import { deckBlocks, docBlocks } from '@/features/investor/read-blocks';
import { investorDeps, investorFeedItems } from './investor';
import { queueEmail } from './mail';
import { setUpBot } from './bot';
import { simulator } from './card';
import { runSimulation } from './card-sim';
import { ApiRefusal, bad, obj, savedSay, sentFile, str } from './mobile-core';
import { saveSocialFile, type MediaRules } from './social-file';
import { invoiceFile, payoutFile } from './sent-invoice';
import { once } from './uploads';
import { isInvestorToken, linkTokenOf } from './investor-link';
import type { Ext } from './mobile-ext';
import { clearSharedReads } from '@almash/kit/src/db/index.ts';

// The Admin portal and the investor portal in the app (apps/piggybank-native, slice admin). Admin screens use the
// staff bearer token (the same signed staff session id the browser cookie holds) and call the same named door reads and
// writes as the website pages, straight from the app (POST /staff/read and /staff/do). This file holds only what the
// website does with server logic that has no door name: the ledger tables, the academy editor, the deck, referral keys,
// staff invites, bills and their files, documents to sign, licensee API keys, shipping addresses, the simulator, social files, and the investor portal (its own sign-in by emailed
// link; the bearer token is the investor session token the website keeps in its cookie, only its hash is stored).
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
const bearer = (req: Request) => /^Bearer ([\x21-\x7e]{36,200})$/.exec(req.headers.get('authorization') ?? '')?.[1] ?? null;

async function staff(req: Request, admin = true): Promise<Session> {
  const t = bearer(req), sid = t ? readSid(env.cookieSecret(), t) : null;
  const s = sid ? await call<Session | null>('session_get', { p_sid: sid }) : null;
  if (!s || s.aal !== 'aal2') throw new ApiRefusal('auth', 'Sign in again.', 401);
  if (admin && s.role !== 'admin' && s.role !== 'super_admin') throw new ApiRefusal('refused', 'Only an Admin can do this.', 403);
  return s;
}
type Tier = 'staff' | 'admin' | 'super';
const door = <T>(s: Session, kind: 'read' | 'do', tier: Tier, name: string, p: Record<string, unknown> = {}) => call<T>('door', { p_sid: s.sid, p_call: `${tier}_${kind}`, p_name: name, p }).then((r) => { if (kind === 'do') clearSharedReads(); return r; });
const refuse = (e: unknown) => new ApiRefusal('refused', dbMessage(e), 400);

/** The form the kit's investor and academy helpers read, rebuilt from the app's JSON body. */
const form = (o: Record<string, unknown>): FormData => { const f = new FormData(); for (const [k, v] of Object.entries(o)) if (typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean') f.set(k, String(v)); return f; };

/** The investor, from the bearer token (the cookie value on the website). */
async function investor(req: Request) {
  const t = bearer(req) ?? '';
  const raw = isInvestorToken(t) ? t : null;
  const me = raw ? await investorMe(investorDeps(), raw) : null;
  if (!raw || !me) throw new ApiRefusal('auth', 'Sign in again.', 401);
  return { me, raw };
}
const absUrl = (d: InvestorDeps, v: string) => new URL(v, d.brand.origin).toString();
/** A document for an investor: a deck link, or a PDF through the 5-minute signed link (the same rule as the website's document route). */
async function investorFile(d: InvestorDeps, raw: string, item: string): Promise<{ kind: 'pdf' | 'link'; url: string; title: string } | null> {
  const f = await d.call<{ version_id: string; version: number; file_kind: string; link_url: string | null; title: string }>('library_file', { session: await sha256Hex(raw), item }).catch(() => null);
  if (!f) return null;
  if (f.file_kind === 'link') return f.link_url && validLink(f.link_url) ? { kind: 'link', url: f.link_url, title: f.title } : null;
  return { kind: 'pdf', title: f.title, url: absUrl(d, await signFileUrl(d.fileSecret, 'GET', f.version_id, { ttlSeconds: 300, filename: downloadName(f.title, f.version), base: '/investor/file' })) };
}
/** Any version of a library document, for an Admin. */
async function adminVersionLink(d: InvestorDeps, staffId: string, version: string): Promise<string | null> {
  if (!UUID.test(version)) return null;
  const v = await d.call<{ version_id: string; file_kind: string; link_url: string | null }>('admin_version', { staff: staffId, version }).catch(() => null);
  if (!v) return null;
  if (v.file_kind === 'link') return v.link_url && validLink(v.link_url) ? v.link_url : null;
  return absUrl(d, await signFileUrl(d.fileSecret, 'GET', v.version_id, { ttlSeconds: 300, base: '/investor/file' }));
}
/** A private file as the app reads it: the bytes as base64. */
function fileOut(f: { body: Uint8Array; contentType: string; name: string } | null) {
  if (!f) throw new ApiRefusal('not_found', 'That file was not found.', 404);
  return { type: f.contentType, name: f.name, base64: Buffer.from(f.body).toString('base64') };
}
export const adminRoutes: Ext = async (req, path, body) => {
  const head = path[0];
  if (head !== 'admin' && head !== 'investor' && head !== 'partner') return undefined;
  const route = `${req.method} /${path.join('/')}`;
  if (head === 'partner') {
    if (route !== 'POST /partner/page') throw new ApiRefusal('not_found', 'That does not exist.', 404);
    const code = str(body.code, 20), key = str(body.key, 80);
    if (!/^[a-z0-9]{4,20}$/.test(code) || !/^[A-Za-z0-9_-]{20,80}$/.test(key)) throw new ApiRefusal('not_found', 'That page link is not right. Ask for a new one.', 404);
    const p = await call<unknown | null>('ref_portal', { p_code: code, p_key_hash: sha256hex(key), p_ip_key: await ipHash() });
    if (!p) throw new ApiRefusal('not_found', 'That page link is not right. Ask for a new one.', 404);
    return { ...(p as object), origin: env.origin() };
  }
  if (head === 'investor') return investorRoute(req, route, body);

  switch (route) {
    // The ledger for one view, as native tables, with its CSV for the share sheet.
    case 'POST /admin/accounting': {
      const s = await staff(req);
      const q = ledgerAsk((k) => str(body[k], 12)) ?? { view: 'tb' as const };
      const d = await door<Record<string, unknown>>(s, 'read', 'admin', 'accounting', q).catch((e) => { throw refuse(e); });
      return {
        views: VIEWS, view: q.view, from: d.from, to: d.to, currency: d.currency, problems: Number(d.problems ?? 0), accounts: Array.isArray(d.accounts) ? d.accounts : [], periods: Array.isArray(d.periods) ? d.periods : [],
        tables: ledgerRows(d), csv: ledgerCsvOf(d), file: `${ledgerName(q.view, d)}.csv`
      };
    }
    // The same view as the PDF of the website's Download PDF.
    case 'POST /admin/accounting/file': {
      const s = await staff(req), q = ledgerAsk((k) => str(body[k], 12));
      if (!q) throw bad('Choose a view.');
      const d = await door<Record<string, unknown>>(s, 'read', 'admin', 'accounting', q).catch((e) => { throw refuse(e); });
      return fileOut({ body: await ledgerPdfOf(q.view, d), contentType: 'application/pdf', name: `${ledgerName(q.view, d)}.pdf` });
    }
    // Interviews: the invitation, a new time and a cancellation, each with its email (src/server/interviews.ts, shared with the website).
    case 'POST /admin/careers/interview': {
      const s = await staff(req);
      return { say: await planInterview((name, p) => door(s, 'do', 'admin', name, p), (k) => str(body[k], 300)).catch((e) => { throw refuse(e); }) };
    }
    case 'POST /admin/careers/interview-cancel': {
      const s = await staff(req);
      return { say: await stopInterview((name, p) => door(s, 'do', 'admin', name, p), str(body.id, 40)).catch((e) => { throw refuse(e); }) };
    }
    // A month of the balance statement, with its PDF when one was chosen (src/server/attestation.ts, shared with the website).
    case 'POST /admin/transparency-upload': {
      const s = await staff(req);
      return { say: savedSay(await publishMonth((name, p) => door(s, 'do', 'admin', name, p), (k) => str(body[k], 5000), await sentFile(body, body.b64), str(body.file_name, 200))) };
    }
    case 'POST /admin/academy': {
      const s = await staff(req);
      const d = await learn.admin(s.sid).catch((e) => { throw refuse(e); }) as AcademyAdminData;
      return { ...d, sections: d.sections.map((x) => ({ ...x, lessons: x.lessons.map((l) => ({ id: l.id, sort: l.sort, title: l.title, scenes_text: scenesText(l.scenes) })) })) };
    }
    case 'POST /admin/academy/save': {
      const s = await staff(req);
      const change = parseAdminChange(form(body));
      if (!change) throw bad('That change was not understood.');
      await learn.save(s.sid, change).catch((e) => { throw refuse(e); });
      return {};
    }
    case 'POST /admin/deck': { await staff(req); return { deck, updates: deckNews, library: LIBRARY.map((d) => ({ slug: d.slug, title: d.title })) }; }
    // a document of the investors' library for an Admin to check, with the source of each part as on the website
    case 'POST /admin/deck/read': {
      await staff(req);
      const doc = LIBRARY.find((d) => d.slug === str(body.slug, 40));
      if (!doc) throw new ApiRefusal('not_found', 'That document was not found.', 404);
      return { title: doc.title, blocks: docBlocks(doc, true) };
    }
    // Write the bot's commands, description, menu button and update address to Telegram now, as the website's button does.
    case 'POST /admin/telegram/setup': {
      const s = await staff(req);
      await door(s, 'read', 'admin', 'tg_groups').catch((e) => { throw refuse(e); });   // the door says who may
      const r = await setUpBot();
      if (!r.ok) throw new ApiRefusal('refused', r.say, 400);
      return { say: r.say };
    }
    case 'POST /admin/emails': { await staff(req); return { catalogue }; }
    // A referral partner: the private page key is made here, shown once, and only its hash is kept.
    case 'POST /admin/referrals/partner': {
      const s = await staff(req);
      const id = str(body.id, 40), code = str(body.code, 20).trim().toLowerCase(), key = randomToken(24);
      try {
        if (id) await door(s, 'do', 'admin', 'referral_partner_save', { id, key_hash: sha256hex(key) });
        else {
          const rate = Number(body.rate_pct);
          if (!/^[a-z0-9]{4,20}$/.test(code) || !Number.isFinite(rate)) throw bad('Enter a code of 4 to 20 letters or digits and a rate.');
          await door(s, 'do', 'admin', 'referral_partner_save', { code, name: str(body.name, 80), email: str(body.email, 200), rate_pct: rate, key_hash: sha256hex(key) });
        }
      } catch (e) { throw e instanceof ApiRefusal ? e : refuse(e); }
      return { link: `${env.origin()}/partners/${code}/${key}` };
    }
    // Bills and rates: a bill with its picture or PDF, and that file again (src/server/bills.ts, shared with the website).
    case 'POST /admin/books-upload': {
      const s = await staff(req);
      const r = await saveBill((kind, name, p) => door(s, kind, 'admin', name, p), (k) => (typeof body[k] === 'string' ? body[k] : ''), body.tax_claim === true || body.tax_claim === 'true', await sentFile(body, body.b64));
      return { message: savedSay(r) };
    }
    // the PDFs of an invoice to anyone and of a partner's payout statement (src/server/sent-invoice.ts)
    case 'POST /admin/invoice/file': { const s = await staff(req); return fileOut(await invoiceFile((name, p) => door(s, 'read', 'admin', name, p), str(body.id, 40))); }
    case 'POST /admin/payout/file': { const s = await staff(req); return fileOut(await payoutFile((name, p) => door(s, 'read', 'admin', name, p), str(body.id, 40))); }
    case 'POST /admin/books/file': { const s = await staff(req); return fileOut(await billFile((kind, name, p) => door(s, kind, 'admin', name, p), str(body.id, 40))); }
    // Documents to sign: each published text with the fields it asks for, the send, and the signed PDF (src/server/esign.ts).
    case 'POST /admin/documents': {
      const s = await staff(req);
      const d = await door<{ agreements: Array<{ body: string }> }>(s, 'read', 'admin', 'esign').catch((e) => { throw refuse(e); });
      return { ...d, agreements: d.agreements.map((a) => ({ ...a, fields: fieldsOf(a.body) })) };
    }
    case 'POST /admin/documents/send': {
      const s = await staff(req);
      const fields = Object.entries(obj(body.fields)).filter((x): x is [string, string] => typeof x[1] === 'string');
      const r = await sendToSign(s.staff_id, () => door(s, 'read', 'admin', 'esign'), { kind: str(body.kind, 60), name: str(body.name, 120), email: str(body.email, 200) }, fields).catch((e) => { throw refuse(e); });
      if ('error' in r) throw bad(r.error);
      return { message: r.ok, link: r.link };
    }
    case 'POST /admin/documents/file': { const s = await staff(req); return fileOut(await signedFile((name, p) => door(s, 'do', 'admin', name, p), str(body.id, 40))); }
    // A licensee's API key: made here, shown once, and only its hash is stored.
    case 'POST /admin/licensing/key': {
      const s = await staff(req);
      return { key: await makeApiKey((p) => door(s, 'do', 'admin', 'api_key_add', p), str(body.business_id, 40), str(body.label, 200)).catch((e) => { throw refuse(e); }) };
    }
    // A team invite (super admin only): the first password is shown once to the inviter and never emailed.
    case 'POST /admin/staff/invite': {
      const s = await staff(req);
      if (s.role !== 'super_admin') throw new ApiRefusal('refused', 'Only the super admin can invite.', 403);
      const email = str(body.email, 200).trim().toLowerCase(), name = str(body.name, 120).trim(), asked = str(body.role, 10), role = asked === 'admin' || asked === 'growth' ? asked : 'support';
      if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email) || !name) throw bad('Enter a name and a valid email address.');
      const secret = newSetupPassword();
      try { await door(s, 'do', 'super', 'staff_invite', { email, name, role, password_hash: await hashPassword(secret) }); await queueEmail('staff_invite', email, { name }); } catch (e) { throw refuse(e); }
      return { secret };
    }
    case 'POST /admin/cards/shipment-address': {
      const s = await staff(req);
      try {
        const r = await door<{ sealed: string; holder: string } | null>(s, 'read', 'admin', 'card_shipment_address', { id: str(body.id, 40) });
        if (!r) return { address: null };
        const a = openAddress(env.keyEnc(), r.holder, r.sealed);
        return { address: [a.name, a.line1, a.line2, `${a.city}${a.region ? `, ${a.region}` : ''} ${a.postal}`, a.country].filter(Boolean) };
      } catch { throw new ApiRefusal('refused', 'The address could not be opened.', 400); }
    }
    case 'POST /admin/cards/simulator': {
      const s = await staff(req);
      const on = !!(await simulator());
      return { on, holders: on ? (await door<{ holders_list: Array<{ id: string; name: string }> }>(s, 'read', 'admin', 'card_overview', {})).holders_list : [] };
    }
    case 'POST /admin/cards/simulate': {
      const s = await staff(req);
      return runSimulation((k) => { const v = body[k]; return typeof v === 'string' || typeof v === 'number' ? String(v) : null; }, { read: (t, n, p) => door(s, 'read', t, n, p), write: (t, n, p) => door(s, 'do', t, n, p) });
    }
    // A social post's file, checked from its bytes like the website's upload.
    case 'POST /admin/social/media': {
      const s = await staff(req, false);
      const rules = await door<MediaRules>(s, 'read', 'staff', 'social_media_rules').catch((e) => { throw refuse(e); });
      const id = str(body.id, 40), bytes = await sentFile(body, body.b64);
      if (!UUID.test(id) || !bytes.length) throw bad('Choose a file to upload.');
      return { message: savedSay(await once(`staff:${s.staff_id}`, 'social-media', req, () => saveSocialFile((kind, name, p) => door(s, kind, 'staff', name, p), rules, id, bytes))) };
    }
    case 'POST /admin/social/media-clear': {
      const s = await staff(req, false);
      const id = str(body.id, 40);
      if (!UUID.test(id)) throw bad('That post was not found.');
      try { const r = await door<{ old_key: string | null }>(s, 'do', 'staff', 'social_media_clear', { id }); if (r.old_key) await fileStore().delete(r.old_key).catch(() => undefined); } catch (e) { throw refuse(e); }
      return {};
    }
    // An image of a post, as a data link (images only, small), so the queue can show what the platform will show.
    case 'POST /admin/social/media-view': {
      const s = await staff(req, false);
      const id = str(body.id, 40);
      if (!UUID.test(id)) throw bad('That post was not found.');
      const r = await door<{ key: string; type: string } | null>(s, 'read', 'staff', 'social_media_file', { id }).catch(() => null);
      const f = r && r.type === 'image' ? await fileStore().get(r.key) : null;
      return { uri: f && f.body.length <= 6 * 1048576 ? `data:${f.contentType};base64,${Buffer.from(f.body).toString('base64')}` : null };
    }
    // Admin > Investors: the library and the people, the same helpers the website's forms use.
    case 'POST /admin/investors': { const s = await staff(req); return adminRead(investorDeps(), s.staff_id).catch((e) => { throw refuse(e); }); }
    case 'POST /admin/investors/save': { const s = await staff(req); const r = await adminSaveInvestor(investorDeps(), s.staff_id, form(body)); if (!r.ok) throw bad(r.message); return { message: r.message }; }
    case 'POST /admin/investors/send-link': { const s = await staff(req); const r = await adminSendLink(investorDeps(), s.staff_id, form(body)); if (!r.ok) throw bad(r.message); return { message: r.message }; }
    case 'POST /admin/investors/archive': { const s = await staff(req); const r = await adminArchive(investorDeps(), s.staff_id, form(body)); if (!r.ok) throw bad(r.message); return { message: r.message }; }
    case 'POST /admin/investors/document': {
      const s = await staff(req);
      const f = form(body);
      if (typeof body.b64 === 'string' && body.b64) f.set('file', new Blob([Buffer.from(body.b64, 'base64')], { type: 'application/pdf' }), 'document.pdf');
      const r = await adminSaveDocument(investorDeps(), s.staff_id, f);
      if (!r.ok) throw bad(r.message);
      return { message: r.message };
    }
    case 'POST /admin/investors/version-link': {
      const s = await staff(req);
      const url = await adminVersionLink(investorDeps(), s.staff_id, str(body.id, 40));
      if (!url) throw new ApiRefusal('not_found', 'That file was not found.', 404);
      return { url };
    }
    default: throw new ApiRefusal('not_found', 'That does not exist.', 404);
  }
};

/** The investor portal: sign-in by emailed link (the same answer for any address), then the library, the updates and the files. */
async function investorRoute(req: Request, route: string, body: Record<string, unknown>): Promise<unknown> {
  const d = investorDeps();
  switch (route) {
    case 'POST /investor/sign-in': {
      const email = str(body.email, 254).trim();
      if (!/^[^@\s<>]+@[^@\s<>]+\.[^@\s<>]+$/.test(email)) throw bad('Enter the email address your invitation went to.');
      const t = await newToken();
      const m = investorEmail(d.brand, { kind: 'sign_in', link: new URL(`/investor/in/${t.token}`, d.brand.origin).toString() });
      await d.call('sign_in_request', { email, link_sha256: t.sha256, subject: m.subject, html: m.html, text: m.text }).catch(() => undefined);
      return { sent: true };
    }
    case 'POST /investor/use-link': {
      const token = linkTokenOf(str(body.link, 400));
      if (!token) throw new ApiRefusal('refused', 'That sign-in link was used or has expired. Ask for a new one.', 400);
      const s = await newToken();
      const r = await d.call<{ ok: boolean }>('sign_in_use', { link_sha256: await sha256Hex(token), session_sha256: s.sha256 }).catch(() => ({ ok: false }));
      if (!r.ok) throw new ApiRefusal('refused', 'That sign-in link was used or has expired. Ask for a new one.', 400);
      return { token: s.token };
    }
    case 'POST /investor/sign-out': {
      const t = bearer(req) ?? '';
      if (isInvestorToken(t)) await d.call('sign_out', { session: await sha256Hex(t) }).catch(() => undefined);
      return {};
    }
    case 'POST /investor/home': {
      const { me, raw } = await investor(req);
      return { me, library: await investorLibrary(d, raw), reading: READING, feed: investorFeedItems() };
    }
    // a document written on the site (/investor/read/[slug]), as blocks the app draws itself
    case 'POST /investor/read': {
      await investor(req);
      const slug = str(body.slug, 40), e = READING.find((x) => x.slug === slug), doc = LIBRARY.find((x) => x.slug === slug);
      if (!e) throw new ApiRefusal('not_found', 'That document was not found.', 404);
      return { title: e.title, blocks: doc ? docBlocks(doc) : deckBlocks(deck, investorFeedItems()) };
    }
    case 'POST /investor/updates': {
      const { me, raw } = await investor(req);
      await investorNoticesRead(d, raw);
      return { me: { ...me, unread: 0 }, feed: investorFeedItems() };
    }
    case 'POST /investor/document': {
      const { raw } = await investor(req);
      const item = str(body.item, 40);
      const f = UUID.test(item) ? await investorFile(d, raw, item) : null;
      if (!f) throw new ApiRefusal('not_found', 'That document was not found.', 404);
      return f;
    }
    default: throw new ApiRefusal('not_found', 'That does not exist.', 404);
  }
}
