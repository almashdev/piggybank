import { NextResponse } from 'next/server';
import { call } from '@/lib/db/repo';
import { randomToken } from '@/lib/crypto/enc';
import { isBot } from '@almash/kit/src/track/shared.ts';
import { safeNext } from '@almash/kit/src/security/safe-next.ts';
import { botLink } from '@/integrations/telegram';
import { dailyKey, publicSettings, visitorId } from '@/server/public';
import { refAttach } from '@/server/referral';

// "Open the bot": every click is a tracked event. The link carries a one-time token, so the bot's /start can be tied
// to this visit. Without a configured bot the visitor lands on the contact page instead of a dead link.
export async function GET(req: Request) {
  const from = safeNext(new URL(req.url).searchParams.get('from'), '/');
  const bot = (await publicSettings()).telegram_bot;
  const no = { 'cache-control': 'no-store', 'x-robots-tag': 'noindex, nofollow' };
  if (!bot || !/^[A-Za-z0-9_]{5,32}$/.test(bot)) return NextResponse.redirect(new URL('/contact?bot=soon', req.url), { status: 302, headers: no });
  let token: string | undefined;
  if (!isBot(req.headers.get('user-agent'))) {
    try {
      const t = randomToken(18), vid = (await visitorId()) ?? (await dailyKey());
      if (await call<boolean>('tg_start_new', { p_vid: vid, p_path: from.split('?')[0], p_token: t })) { token = t; await refAttach('visitor', vid); }
    } catch { /* the link still opens the bot */ }
  }
  return NextResponse.redirect(botLink(bot, token), { status: 302, headers: no });
}
