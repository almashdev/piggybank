import { safeEqual } from '@/lib/crypto/enc';
import { env } from '@/lib/server/env';
import { bot } from '@/server/bot';
import { sendTelegramQueue } from '@/server/jobs';

// Telegram calls this for every update. It must carry the secret token set with setWebhook (compared in constant time);
// without a configured secret, or with a wrong one, the request is refused before anything is read (fail closed).
// Telegram retries on anything but 200, and each update id is handled once (bot_gate).
export async function POST(req: Request) {
  const secret = env.telegramWebhookSecret();
  const got = req.headers.get('x-telegram-bot-api-secret-token') ?? '';
  if (secret.length < 16 || !safeEqual(got, secret)) return new Response('refused', { status: 401, headers: { 'cache-control': 'no-store' } });
  let body: unknown;
  try { body = await req.json(); } catch { return new Response('bad request', { status: 400 }); }
  const r = await bot().handle(body);
  await sendTelegramQueue(5).catch(() => 0);   // what the database queued (a sign-in approval, a notice) goes out now; the tick retries a failure
  return Response.json({ ok: true, result: r });
}
