import { call } from '@/lib/db/repo';
import { safeEqual, sha256hex } from '@/lib/crypto/enc';
import { env } from '@/lib/server/env';
import { parseUpdate } from '@/integrations/telegram';
import { sendTelegramQueue } from '@/server/jobs';

// Telegram calls this for every bot message. It must carry the secret token set with setWebhook; without a configured
// secret, or with a wrong one, the request is refused (fail closed). Telegram retries on anything but 200.
export async function POST(req: Request) {
  const secret = env.telegramWebhookSecret();
  const got = req.headers.get('x-telegram-bot-api-secret-token') ?? '';
  if (secret.length < 16 || !safeEqual(got, secret)) return new Response('refused', { status: 401, headers: { 'cache-control': 'no-store' } });
  let body: unknown;
  try { body = await req.json(); } catch { return new Response('bad request', { status: 400 }); }
  const m = parseUpdate(body);
  if (!m) return Response.json({ ok: true, ignored: true });
  // account links ("/start link_x", "/start login_x") and the 6-digit sign-in code are answered here; all else is the inbox
  const text = m.text.trim(), acct = /^\/start (?:link|login)_([A-Za-z0-9_-]{20,56})$/.exec(text);
  if (acct) await call('tg_account_start', { p_token_hash: sha256hex(acct[1]!), p_tg_user: m.user_id });
  else if (!(/^[0-9]{6}$/.test(text) && (await call<{ handled: boolean }>('tg_account_code', { p_tg_user: m.user_id, p_code: text })).handled)) await call('tg_inbound', { p: m });
  await sendTelegramQueue(5).catch(() => 0);   // the welcome goes out now; the minute tick retries a failure
  return Response.json({ ok: true });
}
