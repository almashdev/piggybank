import { accountPath, signedLink } from '@/features/card/links';
import { call, dbMessage } from '@/lib/db/repo';
import { readJson } from '@/lib/server/body';
import { env } from '@/lib/server/env';
import { getHolder } from '@/server/account';

// From the account inside Telegram to the phone's own browser, signed in: for downloads, which Telegram's view cannot save.
export const dynamic = 'force-dynamic';
export async function POST(req: Request) {
  const H = { 'cache-control': 'no-store' }, h = await getHolder(), b = ((await readJson(req)) ?? {}) as { to?: unknown };
  if (!h) return Response.json({ error: 'Open your account from the bot again.' }, { status: 401, headers: H });
  try { const to = accountPath(b.to); return Response.json({ open: signedLink(env.origin(), await call<string>('tg_app_link', { p_sid: h.sid, p_next: to }), to) }, { headers: H }); }
  catch (e) { return Response.json({ error: dbMessage(e) }, { status: 400, headers: H }); }
}
