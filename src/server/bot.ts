import 'server-only';
import { createHash } from 'node:crypto';
import { checkUpload, storageKey } from '@almash/kit/src/security/upload.ts';
import { COMMANDS, makeBot, type BotDeps } from '@/features/card/bot';
import { appLink } from '@/features/card/links';
import { statementCsv, statementPdf, type Statement } from '@/features/card/statement';
import { telegram } from '@/integrations/telegram';
import { call } from '@/lib/db/repo';
import { env } from '@/lib/server/env';
import { ensureAddress, liveRate } from './card';
import { fileStore } from './files';
import { publicSettings } from './public';

// The bot with everything it needs from the server, its profile in Telegram, and the photos and files people send it.
const officialHandles = async () => { const s = await publicSettings() as Record<string, unknown>; return String(s.bot_official_handles ?? s.telegram_bot ?? '').split(',').map((x) => x.trim().replace(/^@/, '').toLowerCase()).filter(Boolean); };

export const bot = () => makeBot({
  db: (fn, args) => call(fn, args), tg: telegram(), origin: env.origin(), officialHandles, keepFile,
  quote: async (tg, asset, usd) => {
    const rate = await liveRate(asset.split('-')[0]?.toUpperCase() ?? '');
    if (!rate) return { ok: false, say: 'We cannot get a rate for that coin right now. Try another, or again in a minute.' };
    const holder = (await call<{ id: string }>('bot_start', { p_tg: tg, p_username: null, p_first_name: null, p_ref: null })).id;
    const ready = await ensureAddress(holder, asset).catch(() => false);
    if (!ready) return { ok: false, say: 'Your deposit address for that coin is being made. Try again in about a minute.' };
    return call('bot_do', { p_tg: tg, p_op: 'quote_new', p: { asset, mode: 'target_usd', amount: usd, rate: String(rate.usd), rate_source: rate.source } });
  },
  statement: async (tg, month, fmt) => {
    const s = await call<Statement>('bot_get', { p_tg: tg, p_op: 'statement', p: { month: `${month}-01` } });
    if (!s.transactions.length && !s.lines.length) return null;
    const csv = statementCsv(s);
    return { name: `piggybank-${month}.${fmt}`, plain: csv, bytes: fmt === 'pdf' ? await statementPdf(s) : new TextEncoder().encode(csv) };
  }
});

/** The type is read from the bytes, the key is made here, and the database ties the file to the message that carried it. */
async function keepFile(...[updateId, f]: Parameters<BotDeps['keepFile']>): ReturnType<BotDeps['keepFile']> {
  const mb = await call<{ card_evidence_max_mb?: number }>('public_settings').then((s) => Number(s.card_evidence_max_mb) || 10).catch(() => 10);
  if (f.size > mb * 1048576) return { ok: false, say: `That file is larger than ${mb} MB. Send a smaller one, or a photo of it.` };
  const bytes = await telegram().getFile(f.file_id, mb * 1048576);
  if (!bytes) return { ok: false, say: 'I could not fetch that file. Send it again in a minute.' };
  const c = checkUpload(bytes, { kind: 'image_or_pdf', maxBytes: mb * 1048576 });
  if (!c.ok) return { ok: false, say: 'I can keep JPEG and PNG photos and PDF files. Send it as one of those.' };
  const key = storageKey('telegram', c.ext), store = fileStore();
  await store.put(key, bytes, c.contentType);
  try {
    const id = await call<string | null>('tg_file_add', { p: { update_id: updateId, key, name: f.name, type: c.contentType, bytes: bytes.length, sha256: createHash('sha256').update(bytes).digest('hex') } });
    if (!id) await store.delete(key);
    return { ok: true };
  } catch (e) { await store.delete(key).catch(() => undefined); throw e; }
}
/** Photos and files older than the setting go, the bytes first. */
export async function purgeBotFiles(): Promise<number> {
  const due = await call<Array<{ id: string; key: string }>>('tg_files_due'), store = fileStore();
  for (const f of due) { await store.delete(f.key); await call('tg_file_gone', { p_id: f.id }); }
  return due.length;
}

/** What people see before they press Start, the command list, the button beside the message box, and where Telegram sends updates. */
export async function setUpBot(): Promise<{ ok: boolean; say: string }> {
  const secret = env.telegramWebhookSecret(), origin = env.origin();
  if (!env.telegramToken() && !env.fake()) return { ok: false, say: 'The bot token is not set on the server yet.' };
  if (secret.length < 16) return { ok: false, say: 'The webhook secret is not set on the server yet (at least 16 characters).' };
  const tg = telegram();
  const profile = await tg.setProfile({ commands: COMMANDS, menu: { text: 'My account', url: appLink(origin) }, short: 'The official PiggyBank bot: your crypto card, top-ups and support in one chat.',
    description: 'PiggyBank is a crypto card you top up from your own wallet.\n\nHere you see your balance, top up, freeze a card, get an alert for every payment and reach a person.\n\nThis is the only official bot. It never messages you first and never asks for your PIN, CVV or Telegram code.' });
  const hook = await tg.setWebhook(`${origin}/api/webhooks/telegram`, secret);
  if (!profile || !hook) return { ok: false, say: `Telegram refused ${hook ? 'the profile' : 'the address for updates'}. Check the bot token, then try again.` };
  await call('sync_set', { p_key: 'tg_profile', p_value: fingerprint() });
  return { ok: true, say: 'Done. The commands, the description, the My account button and the address for updates are set.' };
}
const fingerprint = () => createHash('sha256').update(JSON.stringify([COMMANDS, env.origin(), env.telegramToken(), env.telegramWebhookSecret(), 1])).digest('hex');
/** After a deploy that changed the commands, the address or the token: set the profile again, by itself. */
export async function syncBotProfile(): Promise<string> {
  if (!env.telegramToken() || env.fake()) return 'no bot';
  if (await call<string | null>('sync_get', { p_key: 'tg_profile' }) === fingerprint()) return 'same';
  const r = await setUpBot();
  if (!r.ok) throw new Error(r.say);
  return 'set';
}
