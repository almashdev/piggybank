import { call } from '@/lib/db/repo';
import { safeEqual } from '@/lib/crypto/enc';
import { env } from '@/lib/server/env';
import { telegram } from '@/integrations/telegram';
import { makeBot } from '@/features/card/bot';
import { statementCsv, type Statement } from '@/features/card/statement';
import { sendTelegramQueue } from '@/server/jobs';
import { ensureAddress, liveRate } from '@/server/card';
import { publicSettings } from '@/server/public';

// Telegram calls this for every update. It must carry the secret token set with setWebhook (compared in constant time);
// without a configured secret, or with a wrong one, the request is refused before anything is read (fail closed).
// Telegram retries on anything but 200, and each update id is handled once (bot_gate).
const bot = () => makeBot({
  db: (fn, args) => call(fn, args), tg: telegram(), origin: env.origin(),
  quote: async (tg, asset, usd) => {
    const sym = asset.split('-')[0]?.toUpperCase() ?? '';
    const rate = await liveRate(sym);
    if (!rate) return { ok: false, say: 'We cannot get a rate for that coin right now. Try another, or again in a minute.' };
    const holder = (await call<{ id: string }>('bot_start', { p_tg: tg, p_username: null, p_first_name: null, p_ref: null })).id;
    await ensureAddress(holder, asset);
    return call('bot_do', { p_tg: tg, p_op: 'quote_new', p: { asset, mode: 'target_usd', amount: usd, rate: String(rate.usd), rate_source: rate.source } });
  },
  statementCsv: async (tg) => {
    const s = await call<Statement>('bot_get', { p_tg: tg, p_op: 'statement', p: {} });
    return s.transactions.length ? { name: `piggybank-${s.month}.csv`, bytes: new TextEncoder().encode(statementCsv(s)) } : null;
  },
  officialHandles: async () => { const s = await publicSettings(); return String((s as Record<string, unknown>).bot_official_handles ?? s.telegram_bot ?? '').split(',').map((x) => x.trim().replace(/^@/, '').toLowerCase()).filter(Boolean); }
});

export async function POST(req: Request) {
  const secret = env.telegramWebhookSecret();
  const got = req.headers.get('x-telegram-bot-api-secret-token') ?? '';
  if (secret.length < 16 || !safeEqual(got, secret)) return new Response('refused', { status: 401, headers: { 'cache-control': 'no-store' } });
  let body: unknown;
  try { body = await req.json(); } catch { return new Response('bad request', { status: 400 }); }
  const r = await bot().handle(body);
  await sendTelegramQueue(5).catch(() => 0);   // what the database queued (welcome, sign-in approval) goes out now; the tick retries a failure
  return Response.json({ ok: true, result: r });
}
