import { accountPath, signedLink } from '@/features/card/links';
import { checkInitData, webAppKey } from '@/integrations/telegram/webapp';
import { call, dbMessage } from '@/lib/db/repo';
import { readJson } from '@/lib/server/body';
import { env } from '@/lib/server/env';
import { getHolder, setHolderCookie } from '@/server/account';

// Signs a person in with the launch data Telegram gave the page: the signature, the age (an hour) and a single use are
// checked here and in the database. The same page loaded again keeps the session it already has. Telegram in a browser
// shows this page in a frame, where the account's cookie does not travel: it gets a one-time link to a tab of its own.
export const dynamic = 'force-dynamic';
const H = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' };
const no = (error: string, status: number) => Response.json({ error }, { status, headers: H });
export async function POST(req: Request) {
  const b = (await readJson(req)) as { init?: unknown; to?: unknown; frame?: unknown } | null;
  if (!b) return no('Open your account from the bot.', 400);
  const d = checkInitData(typeof b.init === 'string' ? b.init : '', webAppKey()), to = accountPath(b.to);
  if (!d.ok) return no(d.why === 'old' ? 'This opening has run out. Close it and open it again from the bot.' : 'Open your account from the bot, so Telegram can say who you are.', 401);
  try {
    const r = await call<{ sid?: string; used?: boolean }>('tg_app_login', { p: { tg: d.user.id, hash: d.hash, auth_at: d.auth_at, username: d.user.username, first_name: d.user.first_name } });
    if (!r.sid) {
      const h = b.frame === true ? null : await getHolder();
      if (h && await call<boolean>('tg_app_same', { p_sid: h.sid, p_tg: d.user.id })) return Response.json({ to }, { headers: H });
      return no('This opening was used already. Close it and open it again from the bot.', 401);
    }
    if (b.frame === true) {
      const t = await call<string>('tg_app_link', { p_sid: r.sid, p_next: to });
      await call('ch_sign_out', { p_sid: r.sid });
      return Response.json({ open: signedLink(env.origin(), t, to) }, { headers: H });
    }
    await setHolderCookie(r.sid);
    return Response.json({ to }, { headers: H });
  } catch (e) { return no(dbMessage(e), 400); }
}
