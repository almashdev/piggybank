import 'server-only';
import { MAX_VOICE_BYTES, VOICE_DAILY_CAP, appVoice } from '@almash/kit/dictation';
import { call } from '@/lib/db/repo';
import { ApiRefusal, holder } from './mobile-core';
import { staffMember } from './mobile-staff';

// "Speak instead of typing" and "Fill by voice" in the phone app, for cardholders and the team. The recording becomes words
// at the speech service (AI_API_* in .env.example) and is not kept. Long numbers in the words are masked.
const CARDHOLDER_CLIPS = 20;
/** The most a recording may take on its way in. */
export const VOICE_BODY = MAX_VOICE_BYTES + 64 * 1024;
export async function voiceRoutes(req: Request, path: string[], body: Record<string, unknown>): Promise<unknown | undefined> {
  if (path.length !== 1 || path[0] !== 'voice' || (req.method !== 'GET' && req.method !== 'POST')) return undefined;
  const staff = await staffMember(req);
  const card = staff ? null : await holder(req);
  if (card?.view_as) { if (req.method === 'GET') return { on: false }; throw new ApiRefusal('refused', 'This is a read-only view.', 403); }
  const who = staff ?? card!.id;
  const form = new FormData();
  if (body.audio instanceof File) form.append('audio', body.audio);
  if (typeof body.seconds === 'string') form.append('seconds', body.seconds.slice(0, 6));
  const r = await appVoice(req.method === 'GET' ? req : new Request(req.url, { method: 'POST', body: form }), {
    who, env: process.env,
    within: (id) => call<boolean>('rate_check', { p_key: `voice:${id}`, p_limit: staff ? VOICE_DAILY_CAP : CARDHOLDER_CLIPS, p_window: '1 day' }).catch(() => false)
  });
  if (!r.body.ok) throw new ApiRefusal(r.body.code, r.body.error, r.status);
  return r.body.data;
}
