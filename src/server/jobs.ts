import 'server-only';
import { call } from '@/lib/db/repo';
import { telegram } from '@/integrations/telegram';
import { sendMail } from '@/integrations/mail';
import { env } from '@/lib/server/env';
import { sha256hex, hmacHex } from '@/lib/crypto/enc';
import { queueAdmins, queueEmail } from './mail';
import { explorerFor } from '@/integrations/explorer';
import { unsubUrl } from './public';
import { unsubscribeHeaders } from '@kit/email/outbox.ts';

// The minute tick: the Node server runs it from its own timer (src/instrumentation.ts); /api/tick runs it on demand. Each
// job is recorded; a first failure emails the admins once, a recovery emails once.
interface Job { name: string; every: number; run: () => Promise<unknown> }

/** Bot messages waiting to go out (staff replies, the welcome, auto replies). */
export async function sendTelegramQueue(limit = 20): Promise<number> {
  const due = await call<Array<{ id: number; chat_id: number; body: string }>>('tg_outbox_due', { p_limit: limit });
  const tg = telegram();
  for (const m of due) {
    const r = await tg.sendMessage(m.chat_id, m.body);
    await call('tg_outbox_done', { p_id: m.id, p_ok: r.ok, p_tg_message_id: r.messageId ?? null, p_error: r.error ?? null });
  }
  return due.length;
}

async function sendEmailQueue(): Promise<number> {
  const due = await call<Array<{ id: string; to_address: string; subject: string; html: string; body_text: string; category: string }>>('email_due', { p_limit: 20 });
  for (const m of due) {
    const r = await sendMail({ from: env.emailFrom(), to: m.to_address, subject: m.subject, html: m.html, text: m.body_text,
      headers: m.category === 'marketing' ? unsubscribeHeaders(unsubUrl(m.to_address)) : undefined }, m.category);
    await call('email_done', { p_id: m.id, p_ok: r.ok, p_provider: r.ok ? r.provider : null, p_message_id: r.ok ? r.id : null, p_error: r.ok ? null : r.error });
  }
  return due.length;
}

/** IndexNow: changed, gated pages only. 429 waits for Retry-After; other failures back off in the database. */
async function sendIndexNow(): Promise<number> {
  const s = await call<{ closed: boolean; indexnow_key: string | null }>('search_state');
  if (s.closed || !s.indexnow_key || !/^[a-f0-9]{32}$/.test(s.indexnow_key)) return 0;
  const paths = await call<string[]>('indexnow_due', { p_limit: 100 });
  if (!paths.length) return 0;
  const origin = env.origin();
  if (env.fake()) { await call('indexnow_done', { p_paths: paths, p_ok: true }); return paths.length; }
  const r = await fetch('https://api.indexnow.org/indexnow', { method: 'POST', headers: { 'content-type': 'application/json; charset=utf-8' }, signal: AbortSignal.timeout(10_000),
    body: JSON.stringify({ host: new URL(origin).host, key: s.indexnow_key, keyLocation: `${origin}/indexnow.txt`, urlList: paths.map((p) => origin + p) }) });
  const retry = Number(r.headers.get('retry-after'));
  await call('indexnow_done', { p_paths: paths, p_ok: r.ok, p_retry_after: r.status === 429 && retry > 0 ? retry : r.status >= 500 ? 600 : null });
  if (!r.ok) throw new Error(`IndexNow answered ${r.status}`);
  return paths.length;
}

/** Careers feed to the central careers page, when a sync address is configured: sent only when the feed changed. */
async function syncCareers(): Promise<string> {
  const url = process.env.CAREERS_SYNC_URL, secret = process.env.CAREERS_SYNC_SECRET;
  if (!url || !secret || !/^https:\/\//.test(url)) return 'off';
  const feed = JSON.stringify({ source: new URL(env.origin()).host, brand: 'PiggyBank', apply_base: `${env.origin()}/careers`, postings: await call('careers_feed') });
  const hash = sha256hex(feed);
  if ((await call<string | null>('sync_get', { p_key: 'careers_hash' })) === hash) return 'unchanged';
  const t = Math.floor(Date.now() / 1000);
  const r = await fetch(url, { method: 'POST', body: feed, signal: AbortSignal.timeout(10_000),
    headers: { 'content-type': 'application/json', 'x-careers-signature': `t=${t},v1=${hmacHex(secret, `${t}.${feed}`)}` } });
  if (!r.ok) throw new Error(`careers sync answered ${r.status}`);
  await call('sync_set', { p_key: 'careers_hash', p_value: hash });
  return 'sent';
}

/** Concierge payments: look at each open quote's address on the chain (test chain in fake mode) and record what arrived. */
async function watchPayments(): Promise<number> {
  const open = await call<Array<{ id: string; address: string; token: string; network: string }>>('pay_watch');
  if (!open.length) return 0;
  const explorer = explorerFor((await call<{ mode: string }>('concierge_state')).mode);
  for (const q of open) {
    for (const t of await explorer.transfers(q.address, q.token, q.network)) {
      const r = await call<{ paid_now?: boolean; email?: string; offer?: string }>('pay_seen', { p_request: q.id, p_txid: t.txid, p_amount: Number(t.amount), p_confirmations: t.confirmations });
      if (r.paid_now && r.email) await queueEmail('concierge_paid', r.email, { offer: r.offer }, `paid:${q.id}`);
    }
  }
  return open.length;
}

async function health(): Promise<string> {
  const h = await call<{ ok: boolean; notes: string[] }>('health_probe');
  if (!h.ok) throw new Error(h.notes.join(' '));
  return 'ok';
}

const JOBS: Job[] = [
  { name: 'telegram', every: 1, run: () => sendTelegramQueue() },
  { name: 'email', every: 1, run: sendEmailQueue },
  { name: 'payments', every: 1, run: watchPayments },
  { name: 'leads_unassigned', every: 1, run: () => call('job_leads_unassigned') },
  { name: 'indexnow', every: 5, run: sendIndexNow },
  { name: 'careers_sync', every: 5, run: syncCareers },
  { name: 'health', every: 5, run: health },
  { name: 'purge', every: 1440, run: () => call('job_purge') }
];

export async function runTick(now = new Date()): Promise<Array<{ name: string; ok: boolean; ms: number; error?: string }>> {
  const minute = Math.floor(now.getTime() / 60_000);
  const out: Array<{ name: string; ok: boolean; ms: number; error?: string }> = [];
  for (const j of JOBS) {
    if (minute % j.every !== 0) continue;
    const t = Date.now();
    let ok = true, error: string | undefined;
    try { await j.run(); } catch (e) { ok = false; error = (e as Error).message.slice(0, 300); }
    const ms = Date.now() - t;
    out.push({ name: j.name, ok, ms, error });
    try {
      const r = await call<{ alert: string | null }>('job_record', { p_job: j.name, p_ok: ok, p_ms: ms, p_error: error ?? null });
      const stamp = now.toISOString().slice(0, 13);
      if (r.alert === 'failed') await queueAdmins(j.name === 'health' ? 'staff_site_alert' : 'staff_job_failed', { job: j.name, error, note: error }, `job:${j.name}:${stamp}`);
      if (r.alert === 'recovered' && j.name === 'health') await queueAdmins('staff_site_recovered', {}, `ok:${j.name}:${stamp}`);
    } catch { /* the database is away: the next tick records it */ }
  }
  return out;
}
