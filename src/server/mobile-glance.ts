import 'server-only';
import { runLive, type LivePhone } from '@almash/kit/src/glance/live-push.ts';
import { call } from '@/lib/db/repo';
import { readSid } from '@/lib/auth/cookie';
import { env } from '@/lib/server/env';
import { nativePushSender } from '@/integrations/push/native';
import { GLANCE_MIN_APP, glanceView, LOOK, readCard, readPhone, type GlanceFacts } from './glance-view';
import { ApiRefusal, bad } from './mobile-core';
import type { Ext } from './mobile-ext';

// The widget and the Lock Screen and Dynamic Island card (REQ-120). The app posts the phone it runs on and gets what to show; it
// tells when a card runs or is over; and a phone nobody is signed in on is forgotten. The sign-in says whose phone it is, never the
// body, and none of this counts as the person using the site.
export const glanceRoutes: Ext = async (req, path, body) => {
  const route = `${req.method} /${path.join('/')}`;
  if (!['POST /glance', 'POST /staff/glance', 'POST /glance/card', 'POST /glance/forget'].includes(route)) return undefined;
  if (route === 'POST /glance/forget') {
    // its own secret alert address is the only proof a signed-out phone can give, and all it can do is forget that phone
    const { token } = readPhone(body);
    if (token) await call('glance_phone_drop', { p_who: null, p_token: token });
    return {};
  }
  const m = /^Bearer ([\x21-\x7e]{36,200})$/.exec(req.headers.get('authorization') ?? '');
  const sid = m ? readSid(env.cookieSecret(), m[1]) : null;
  if (route === 'POST /glance/card') {
    const c = readCard(body);
    if (!c) throw bad('That is not a card.');
    if (!sid) throw new ApiRefusal('auth', 'Sign in again.', 401);
    return call('glance_card_of', { p: { ...c, sid } });
  }
  const phone = readPhone(body);
  const a = sid ? await call<{ showing: string | null; seen: string[]; facts: GlanceFacts } | null>('glance_open', { p: { ...phone, kind: route === 'POST /glance' ? 'cardholder' : 'staff', sid } }) : null;
  if (!a) throw new ApiRefusal('auth', 'Sign in again.', 401);
  const { view, refused } = glanceView(a.facts);
  if (refused.length) console.warn(`glance ${a.facts.kind}: ${refused.join('; ')}`);   // what was refused and why, never the words
  return { view, showing: a.showing, seen: a.seen };
};

/** The card while the app is closed: each minute the phones that are due, or that a change just touched (0093), are looked at. */
export async function runGlance(): Promise<unknown> {
  const sender = nativePushSender();
  if (!sender) return 0;
  return runLive({
    due: (limit) => call<LivePhone[]>('glance_due', { p_limit: limit }),
    view: async (who) => glanceView(await call<GlanceFacts>('glance_facts', { p_who: who })).view,
    send: (d) => sender.sendLive(d),
    done: (results) => call('glance_result', { p: results })
  }, { look: LOOK, minApp: GLANCE_MIN_APP });
}
