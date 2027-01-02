import 'server-only';
import { call } from '@/lib/db/repo';
import { telegram } from '@/integrations/telegram';
import { gscSync } from '@/integrations/search';
import { INDEXNOW_ENDPOINT, indexNowBody, indexNowKey, indexNowSubmit } from '@almash/kit/src/seo/indexnow.ts';
import { nextOffer, type OfferPlace } from '@/lib/seo-grid/offer';
import { stageOf } from '@/lib/stage';
import { seoParts, sitePages } from './seo-grid';
import { sendMail } from '@/integrations/mail';
import { env } from '@/lib/server/env';
import { callVars, type Call } from './calls';
import { queueAdmins, queueAsked, queueEmail, queueGreeting } from './mail';
import { runGreetings, type GreetingRow } from '@almash/kit/greetings/model';
import { licenseeFrom } from '../../emails/src/licensee.ts';
import { checkLinks, fxSync, growthTick, licenceInvoices } from './growth';
import { explorerFor } from '@/integrations/explorer';
import { phoneAlertsRefused } from '@almash/kit/push';
import { spreadOf } from '@almash/kit/src/platform/tick.ts';
import { push } from '@/integrations/push';
import { nativePushSender } from '@/integrations/push/native';
import { runGlance } from './mobile-glance';
import { publicSettings, statusSubUrl, unsubUrl } from './public';
import { joinDue } from '@almash/kit/email';
import { unsubscribeHeaders } from '@almash/kit/src/email/outbox.ts';
import { adminDigest, type DigestLine } from '@almash/kit/src/email/admin-digest.ts';
import { maskPersonal } from '@almash/kit/src/db/friendly.ts';
import { liveRate, processIssuerEvents, reconcile, runIssuerCommands, sendCardMail } from './card';
import { deleteAccounts } from './deletion';
import { fundWaiting } from './deposits';
import { appLink, isAccountLink } from '@/features/card/links';
import { purgeBotFiles, syncBotProfile } from './bot';
import { mailInOn, mailInSweep } from './mail-in';
import { makeSignedCopies } from './esign';
import { signDocs } from './sign-docs';
import { statusChannel, statusProbe } from './status-checks';
import { walkPages, watchPages } from './page-watch';
import { calendarAttachment } from '@/features/team/calendar';
import { invoiceAttachment } from './sent-invoice';
import { allFailed, didWork, type Outcome } from './send-outcome';
import { channelHealth, publishDue, pullInbox, pullMetrics, refreshTokens, socialTick } from './social';

// The minute tick: the Node server runs it from its own timer (src/instrumentation.ts); /api/tick runs it on demand. Each
// job is recorded; a first failure emails the admins once, a recovery emails once.
interface Job { name: string; every: number; run: (now?: Date, all?: boolean) => Promise<unknown> }

/** Bot messages waiting to go out (staff replies, the welcome, auto replies). */
export async function sendTelegramQueue(limit = 20): Promise<number> {
  const due = await call<Array<{ id: number; chat_id: number; body: string; buttons: Array<Array<{ text: string; data?: string; url?: string }>> | null; edit: number | null; reply_to: number | null }>>('tg_outbox_due', { p_limit: limit });
  const tg = telegram(), origin = env.origin();
  // a page of the account opens inside Telegram, signed in; that needs https and a private chat
  const link = (text: string, path: string, chat: number) => (isAccountLink(path) && chat > 0 && origin.startsWith('https://') ? { text, app: appLink(origin, path) } : { text, url: `${origin}${path}` });
  const out: Outcome[] = [];
  for (const m of due) {
    // link buttons carry a path on this site; callback buttons carry a single-use nonce made by the database
    const buttons = m.buttons?.map((row) => row.map((b) => (b.url ? link(b.text, b.url, m.chat_id) : { text: b.text, data: b.data ?? '' })));
    const r = await tg.sendMessage(m.chat_id, m.body, { ...(buttons?.length ? { buttons } : {}), ...(m.edit ? { editMessageId: m.edit } : {}), ...(m.reply_to ? { replyTo: m.reply_to } : {}) });
    await call('tg_outbox_done', { p_id: m.id, p_ok: r.ok, p_tg_message_id: r.messageId ?? null, p_error: r.error ?? null });
    out.push({ ok: r.ok, error: r.error, own: /^(blocked|refused):|chat not found|deactivated/i.test(r.error ?? '') });
  }
  allFailed('Telegram', out);
  return out.filter((r) => r.ok).length;
}

/** Messages to a lead: each carries the stop link and the List-Unsubscribe header like marketing mail. */
const FOLLOW_UP = new Set(['lead_follow_up', 'form_finish', 'lead_answer']);

async function sendEmailQueue(): Promise<number> {
  const due = await call<Array<{ id: string; code: string; to_address: string; subject: string; html: string; body_text: string; category: string; attempts: number; from_address: string | null; from_name: string | null; calendar: string | null; headers: Record<string, string> | null; invoice_id: string | null }>>('email_due', { p_limit: 20 });
  const out: Outcome[] = [];
  // an answer to any of our emails comes to the inbox, once we receive email
  const replies = due.length && mailInOn() ? (await publicSettings()).support_email : '';
  // emails to one person that are due now go as one (kit email/combine): one send, the same result for each. The database already counted this try
  const from = (m: (typeof due)[number]) => licenseeFrom(m.from_name, m.from_address) ?? env.emailFrom();
  for (const { row: m, of } of joinDue(due.map((d) => ({ ...d, to: d.to_address, text: d.body_text, attempts: d.attempts - 1, sender: from(d), unsubscribeUrl: FOLLOW_UP.has(d.code) ? unsubUrl(d.to_address) : undefined })))) {
    const files = of.flatMap((x) => (x.calendar ? [calendarAttachment(x.calendar)] : []));
    let broken = '';   // an invoice never leaves without its PDF, and one that cannot be made holds up no other email
    for (const x of of) if (x.invoice_id) await invoiceAttachment(x.invoice_id).then((f) => files.push(f), (e: Error) => { broken = `The PDF was not made: ${e.message}`.slice(0, 200); });
    const r: Awaited<ReturnType<typeof sendMail>> = broken ? { ok: false, error: broken, own: false } : await sendMail({ from: m.sender, to: m.to, subject: m.subject, html: m.html, text: m.text,
      headers: m.category === 'marketing' || FOLLOW_UP.has(m.code) ? unsubscribeHeaders(unsubUrl(m.to)) : m.headers ?? undefined, ...(replies && !m.from_address ? { reply_to: replies } : {}), ...(files.length ? { attachments: files } : {}) });
    for (const { id } of of) await call('email_done', { p_id: id, p_ok: r.ok, p_provider: r.ok && r.provider !== 'fake' ? r.provider : null, p_message_id: r.ok ? r.id : null, p_error: r.ok ? null : r.error });
    out.push(r);
  }
  allFailed('Email', out);
  return out.filter((r) => r.ok).length;
}

/** Staff alerts by email (the to-do, the push and the bot message are made by the database with it). */
async function sendStaffMail(): Promise<number> {
  return queueAsked('staff', 20);
}

/** Notices the database made for people without a card account, or by the calendar: licence invoices due, late or paid, applicants, incidents by email. */
async function sendNotices(): Promise<number> {
  await call('comms_tick');
  return queueAsked('comms', 100, (m) => (m.code === 'status_incident' ? { ...m.vars, stop_link: statusSubUrl(m.to, 'stop') } : FOLLOW_UP.has(m.code) ? { ...m.vars, stop_link: unsubUrl(m.to) } : m.vars));
}

/** Search Console, once a day (the database holds the gate): the pages inspected are all pages of the site outside the grids. */
async function syncSearchConsole(): Promise<void> {
  await gscSync({ begin: async () => call<{ due: boolean }>('gsc_sync_begin', { p_pages: (await sitePages()).map((r) => ({ path: r.path })) }), finish: (p) => call('gsc_sync_finish', { p }) });
}

/** IndexNow: pages that are new or changed. 429 waits for Retry-After; other failures back off in the database. */
async function sendIndexNow(): Promise<number> {
  const s = await call<{ closed: boolean; indexnow_key: string | null }>('search_state');
  if (s.closed || stageOf() === 'staging') return 0;
  const paths = await call<string[]>('indexnow_due', { p_limit: 100 });
  if (!paths.length) return 0;
  const origin = env.origin();
  if (env.fake()) { await call('indexnow_done', { p_paths: paths, p_ok: true }); return paths.length; }
  const r = await fetch(INDEXNOW_ENDPOINT, { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, signal: AbortSignal.timeout(10_000), body: JSON.stringify(indexNowBody(origin, indexNowKey(origin, s.indexnow_key), paths)) });
  const retry = Number(r.headers.get('retry-after'));
  await call('indexnow_done', { p_paths: paths, p_ok: r.ok, p_retry_after: r.status === 429 && retry > 0 ? retry : r.status >= 500 ? 600 : null });
  if (!r.ok) throw new Error(`IndexNow answered ${r.status}`);
  return paths.length;
}

/** Every page told to Bing (0143): the site's own pages when they are new or their content changed, and a day's share of the grids, the
 *  strongest first, until all are told. A refusal waits a day; the third in a row opens a To do. */
async function offerPages(): Promise<number> {
  if (stageOf() === 'staging') return 0;
  await call('indexnow_own', { p_pages: await sitePages() });
  const due = await call<(OfferPlace & { max: number; indexnow_key: string | null }) | null>('offer_due');
  if (!due) return 0;
  const w = nextOffer(await seoParts(), due, due.max), origin = env.origin();
  try { if (w.paths.length && !env.fake()) await indexNowSubmit(origin, indexNowKey(origin, due.indexnow_key), w.paths); }
  catch (e) { await call('offer_fail', { p_error: (e as Error).message.slice(0, 200) }); return 0; }
  await call('offer_store', { p_part: w.to.part, p_pos: w.to.pos, p_sent: w.paths.length, p_end: w.end });
  return w.paths.length;
}

/** Crypto payments: look once at each receiving address that has an open quote or licence invoice (test chain in fake
 *  mode) and let the database match every transfer by route, exact amount and time (`pay_match`). The addresses are shared
 *  between quotes, so a transfer is never offered to a quote it was not sent for. */
async function watchPayments(): Promise<number> {
  const routes = await call<Array<{ address: string; token: string; network: string }>>('pay_routes');
  if (!routes.length) return 0;
  const explorer = explorerFor((await call<{ mode: string }>('concierge_state')).mode);
  for (const q of routes) {
    for (const t of await explorer.transfers(q.address, q.token, q.network)) {
      const r = await call<{ kind?: string; request_id?: string; paid_now?: boolean; email?: string; offer?: string; business_id?: string }>('pay_match', { p_token: q.token, p_network: q.network, p_txid: t.txid, p_amount: Number(t.amount), p_confirmations: t.confirmations, p_at: t.at ?? null });
      if (r.kind === 'request' && r.paid_now && r.email) await queueEmail('concierge_paid', r.email, { offer: r.offer }, `paid:${r.request_id}`, r.business_id);
    }
  }
  return routes.length;
}

/** Reminders and the team's summaries: the database says what is due, each once; the emails go through the outbox. */
async function sendReminders(): Promise<number> {
  type Due = Array<{ code: string; to: string; vars: Record<string, string | number>; dedupe: string; business_id?: string }>;
  const due = [...(await call<Due>('reminders_due')), ...(await call<Due>('review_asks_due'))];
  for (const r of due) await queueEmail(r.code, r.to, r.code === 'call_reminder' ? callVars(r.vars as unknown as Call) : r.vars, r.dedupe, r.business_id);
  return due.length;
}

/** Changes of a cardholder's email whose waiting time is over: applied by the database, then the old address hears it. */
async function finishEmailChanges(): Promise<number> {
  const done = await call<Array<{ old: string | null; new: string }>>('ch_email_change_due');
  for (const c of done) if (c.old) await queueEmail('cardholder_security_notice', c.old, { what: 'The email address of your account was changed. This address no longer signs in.', gone: 'yes' });
  return done.length;
}

/** Push notices: a push carries no text, it only wakes the browser. Without the push keys nothing is sent and notices wait. */
async function sendPush(): Promise<number> {
  const sender = push();
  if (!sender) return 0;
  const due = await call<Array<{ id: number; endpoint: string }>>('push_due', { p_limit: 50 });
  const out: Outcome[] = [];
  for (const n of due) {
    const r = await sender.send(n.endpoint);
    await call('push_done', { p_id: n.id, p_ok: r.ok, p_gone: r.gone === true });
    out.push({ ok: r.ok, error: r.error, own: r.gone === true });
  }
  allFailed('Browser alerts', out);
  return out.filter((r) => r.ok).length;
}
/** Phone alerts of the native app: up to 50 due alerts each through Firebase, the outcomes recorded (a removed app forgets its phone). Without the Firebase key the queue waits. */
async function sendNativePush(): Promise<number> {
  const sender = nativePushSender();
  if (!sender) return 0;
  const due = await call<Array<{ id: number; token: string; platform: string; payload: Record<string, unknown> }>>('native_push_due', { p_limit: 50 });
  const results: Array<Record<string, unknown>> = [];
  for (const d of due) results.push({ id: d.id, ...(await sender.send(d)) });
  if (results.length) await call('native_push_done', { p: { results } });
  // Apple or Firebase refuses our keys: the failed job reaches self-healing, which tells the Admins; the next alert that goes closes it
  const why = phoneAlertsRefused();
  if (why) throw new Error(why);
  return results.filter((r) => r.outcome === 'sent').length;
}
/** Campaigns being sent: the next addresses (people who agreed, each once, within the day's ceiling) go to the outbox. */
async function sendCampaigns(): Promise<number> {
  const batch = await call<Array<{ campaign_id: string; to: string; subject: string; heading: string; body: string; button_label: string | null; button_path: string | null; promo_code: string | null }>>('campaign_batch', { p_limit: 50 });
  for (const m of batch) {
    await queueEmail('marketing_campaign', m.to, { subject: m.subject, heading: m.heading, body: m.body, button_label: m.button_label, button_path: m.button_path, promo_code: m.promo_code }, `camp:${m.campaign_id}:${m.to}`);
  }
  return batch.length;
}

/** Holiday greetings (REQ-088): the database says if today has one and who gets it. Fewer a minute than the outbox sends, and before
 *  the outbox, so one that was held back is stopped on the next day before it can leave. */
const sendGreetings = () => runGreetings({ open: () => call('greeting_open'), next: (n) => call<GreetingRow[]>('greeting_next', { p_limit: n }), queue: queueGreeting }, 15);

/** Digest emails for cardholders who chose daily or weekly: one email listing what was held, once. */
async function sendDigests(): Promise<number> {
  const due = await call<Array<{ to: string; count: number; titles: string; day: string }>>('notify_digest_due');
  for (const d of due) await queueEmail('cardholder_digest', d.to, { count: d.count, titles: d.titles }, `digest:${d.to}:${d.day}`);
  return due.length;
}

/** The books: post every money event that has no entry yet, once (dated in Toronto), then send the monthly statement the database returns. */
async function postLedger(): Promise<number> {
  await call('books_tick');   // bills that repeat and invoices that are late, before the books are posted
  const r = await call<{ posted: number; failed: number; notices: Array<{ code: string; to: string[]; vars: Record<string, string> }> }>('ledger_sweep', { p_limit: 500 });
  for (const n of r.notices) for (const to of n.to) await queueEmail(n.code, to, n.vars, `ledger:${n.vars.month}:${to}`);
  return r.posted;
}

/** The Admins' daily email (migration 0042): staff mail held back by their own choice, one email per Admin from 07:00 Toronto. */
async function sendAdminDigests(): Promise<number> {
  const due = await call<Array<{ staff_id: string; email: string; name: string; lines: DigestLine[] }>>('admin_digests');
  for (const d of due) {
    const m = adminDigest(d.lines, `${env.origin()}/admin`);
    await queueEmail('admin_digest', d.email, { name: d.name, lines: m.items.map((i) => `${i.line}${i.more > 0 ? ` (and ${i.more} more like it)` : ''}`).join('\n'), count: d.lines.reduce((n, l) => n + (l.times ?? 1), 0) }, `admin_digest:${d.staff_id}:${Math.max(...m.ids)}`);
    await call('admin_digest_done', { p_staff: d.staff_id, p_ids: m.ids });
  }
  return due.length;
}

async function health(): Promise<string> {
  const h = await call<{ ok: boolean; notes: string[] }>('health_probe');
  if (!h.ok) throw new Error(h.notes.join(' '));
  return 'ok';
}

const JOBS: Job[] = [
  { name: 'issuer_events', every: 1, run: () => processIssuerEvents() },
  { name: 'issuer_commands', every: 1, run: () => runIssuerCommands() },
  { name: 'card', every: 1, run: () => call('card_tick') },
  { name: 'topups_waiting', every: 1, run: () => fundWaiting(liveRate) },
  { name: 'card_mail', every: 1, run: sendCardMail },
  { name: 'status_channel', every: 60, run: statusChannel },
  { name: 'status_probe', every: 1, run: statusProbe },
  { name: 'staff_mail', every: 1, run: sendStaffMail },
  { name: 'notices', every: 1, run: sendNotices },
  { name: 'social_channels', every: 60, run: channelHealth },
  { name: 'social_publish', every: 1, run: publishDue },
  { name: 'social_calendar', every: 60, run: socialTick },
  { name: 'social_metrics', every: 1440, run: pullMetrics },
  { name: 'social_inbox', every: 5, run: pullInbox },
  { name: 'reconcile', every: 1440, run: reconcile },
  { name: 'telegram', every: 1, run: () => sendTelegramQueue() },
  { name: 'bot_digest', every: 15, run: () => call('job_bot_digest') },
  { name: 'bot_profile', every: 15, run: syncBotProfile },
  { name: 'bot_files', every: 1440, run: purgeBotFiles },
  { name: 'mail_in', every: 60, run: mailInSweep },
  { name: 'greetings', every: 1, run: sendGreetings },
  { name: 'email', every: 1, run: sendEmailQueue },
  { name: 'signed_copies', every: 1, run: makeSignedCopies },
  { name: 'signed_pdfs', every: 1, run: () => signDocs.copies() },
  { name: 'signed_pdfs_clear', every: 60, run: () => signDocs.clearFiles() },
  { name: 'signed_pdfs_check', every: 1440, run: () => signDocs.check() },
  { name: 'payments', every: 1, run: watchPayments },
  { name: 'leads_unassigned', every: 1, run: () => call('job_leads_unassigned') },
  { name: 'lead_follow', every: 5, run: () => call('lead_follow') },   // forms left unfinished (0114)
  { name: 'follow_ups', every: 5, run: () => call('job_follow_ups') },   // what was left unfinished, leads nobody took, chat answers nobody saw (0132)
  { name: 'push', every: 1, run: sendPush },
  { name: 'phone_push', every: 1, run: sendNativePush },
  { name: 'glance', every: 1, run: runGlance },
  { name: 'campaigns', every: 1, run: sendCampaigns },
  { name: 'ledger', every: 1, run: postLedger },
  { name: 'growth', every: 15, run: growthTick },
  { name: 'growth_links', every: 60, run: checkLinks },
  { name: 'fx', every: 180, run: () => fxSync() },
  { name: 'licence_invoices', every: 360, run: licenceInvoices },
  { name: 'social_tokens', every: 1440, run: refreshTokens },
  { name: 'digests', every: 60, run: sendDigests },
  { name: 'reminders', every: 5, run: sendReminders },
  { name: 'waiting', every: 5, run: () => call('waiting_sweep') },   // people who wait for an answer (0120)
  { name: 'page_watch', every: 60, run: watchPages },
  { name: 'page_walk', every: 1, run: () => walkPages() },   // at night, every public page (0150)
  { name: 'email_changes', every: 5, run: finishEmailChanges },
  { name: 'chat_close', every: 5, run: () => call('job_chat_auto_close') },
  { name: 'usage', every: 5, run: () => call('job_usage') },
  { name: 'indexnow', every: 5, run: sendIndexNow },
  { name: 'offer_pages', every: 60, run: offerPages },   // every page told to Bing, a share a day (0143)
  { name: 'gsc', every: 30, run: syncSearchConsole },
  { name: 'seo_missing', every: 1440, run: () => call('job_seo_missing') },
  { name: 'health', every: 5, run: health },
  { name: 'crash_sweep', every: 60, run: () => call('crash_todos_sweep') },
  { name: 'admin_digest', every: 15, run: sendAdminDigests },
  { name: 'account_deletion', every: 5, run: deleteAccounts },
  { name: 'slow_pages', every: 60, run: () => call('slow_pages_tick') },   // team pages that opened slowly yesterday (0144)
  { name: 'milestones', every: 1, run: () => call('milestone_tick') },   // visitors at once, requests in a day (0144)
  { name: 'purge', every: 1440, run: () => call('job_purge') },
  { name: 'notices_purge', every: 1440, run: () => call('holder_notices_purge') }
];

type JobResult = { name: string; ok: boolean; ms: number; error?: string };

/** Self-healing (migration 0042), the tick's part: report each job's result, run again once the jobs a fix asked for, then run the
 *  engine. A failing report or engine never stops the tick: it shows as the `heal` result. Messages lose emails and numbers first. */
async function healStep(out: JobResult[]): Promise<void> {
  const t0 = Date.now();
  // the names of every job go first: a failure of a job that is no longer in the plan is forgotten (0144)
  const rows = (r: JobResult[]) => [{ plan: JOBS.map((j) => j.name) }, ...r.map((x) => ({ name: x.name, ok: x.ok, error: x.error ? maskPersonal(x.error) : null }))];
  try {
    const again = await call<string[]>('heal_tick_report', { p: rows(out) });
    const redo: JobResult[] = [];
    for (const j of JOBS.filter((x) => again.includes(x.name))) {
      const t1 = Date.now();
      try { await j.run(); redo.push({ name: j.name, ok: true, ms: Date.now() - t1 }); }
      catch (e) { redo.push({ name: j.name, ok: false, ms: Date.now() - t1, error: (e as Error).message.slice(0, 300) }); }
    }
    if (redo.length) { await call('heal_tick_report', { p: rows(redo) }); out.push(...redo); }
    await call('job_heal');
    out.push({ name: 'heal', ok: true, ms: Date.now() - t0 });
  } catch (e) {
    out.push({ name: 'heal', ok: false, ms: Date.now() - t0, error: (e as Error).name });
  }
}

/** `all` runs every job now, whatever its pace (the tick route's ?all=1, for a deploy check or a person in a hurry). */
export async function runTick(now = new Date(), all = false): Promise<Array<{ name: string; ok: boolean; ms: number; error?: string }>> {
  const minute = Math.floor(now.getTime() / 60_000);
  const out: Array<{ name: string; ok: boolean; ms: number; error?: string }> = [];
  for (const j of JOBS) {
    // the jobs of every N minutes each have a minute of their own, so they do not all start together
    if (!all && (minute - spreadOf(j.name, j.every, 'piggybank')) % j.every !== 0) continue;
    const t = Date.now();
    let ok = true, error: string | undefined, did: number | null = null;
    try { did = didWork(await j.run(now, all)); } catch (e) { ok = false; error = (e as Error).message.slice(0, 300); }
    const ms = Date.now() - t;
    out.push({ name: j.name, ok, ms, error });
    try {
      const r = await call<{ alert: string | null }>('job_record', { p_job: j.name, p_ok: ok, p_ms: ms, p_error: error ?? null, p_did: did });
      const stamp = now.toISOString().slice(0, 13);
      if (r.alert === 'failed') await queueAdmins(j.name === 'health' ? 'staff_site_alert' : 'staff_job_failed', { job: j.name, error, note: error }, `job:${j.name}:${stamp}`);
      if (r.alert === 'recovered' && j.name === 'health') await queueAdmins('staff_site_recovered', {}, `ok:${j.name}:${stamp}`);
    } catch { /* the database is away: the next tick records it */ }
  }
  await healStep(out);
  return out;
}
