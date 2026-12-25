import Constants from 'expo-constants';
import { addPushToStartTokenListener } from 'expo-widgets';
import { report } from '@almash/kit/native-app/problem';
import { createGlance, type GlanceAnswer, type GlancePhone, type HomeWidget, type LiveFactory } from '@almash/kit/native-app/glance';
import { isSample, openApi, peekSignIns, platform, withSignIn } from './session';
import { phoneToken } from './push';
import home from './widgets/glance';
import live from './widgets/live';
import { look } from './widgets/look';

// The Home Screen and Lock Screen widget, and the card on the Lock Screen and in the Dynamic Island (REQ-120). The words come from
// the site (src/server/glance-view.ts). A phone with both sign-ins shows the person's own card; the team's work shows on a phone
// with the team sign-in only. This can run behind the Lock Screen, where the Keychain is closed: then everything stays as it is.
const forget = async (token: string | null) => { if (token) await openApi.post('/glance/forget', { token }); };
async function read(p: GlancePhone): Promise<GlanceAnswer> {
  if (isSample) return null;
  const s = await peekSignIns().catch(() => null);
  if (!s) return null;
  for (const [token, path] of [[s.customer, '/glance'], [s.staff, '/staff/glance']] as const) {
    if (!token) continue;
    const r = await withSignIn(token).post<Exclude<GlanceAnswer, 'out' | null>>(path, p);
    if (r.ok) return r.data;
    if (r.code !== 'auth') return null;   // no signal: the phone keeps what it shows
  }
  await forget(p.token);
  return 'out';
}
export const glance = createGlance({
  platform, app: Constants.expoConfig?.version ?? '0.0.0', look, home: home as HomeWidget | null, live: live as LiveFactory | null,
  onStartToken: addPushToStartTokenListener, phone: phoneToken, read,
  async card(c) {
    const t = (await peekSignIns()).customer;
    if (!t) return;
    const r = await withSignIn(t).post('/glance/card', c);
    if (!r.ok) throw new Error(`glance card: ${r.code}`);
  },
  report: (e, part) => report(e, `glance ${part}`)
});
