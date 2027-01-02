import 'server-only';
import { apiConfFrom } from '@almash/kit/ai';
import { MAX_VOICE_BYTES, VOICE_DAILY_CAP, appVoice } from '@almash/kit/dictation';
import { call } from '@/lib/db/repo';
import { ApiRefusal, holder } from './mobile-core';
import { staffMember } from './mobile-staff';

// "Speak instead of typing" on the website and in the phone app, and "Fill by voice" in the app, for cardholders and the team. The recording becomes words
// at the speech service (AI_API_* in .env.example) and is not kept. Long numbers in the words are masked.
const CARDHOLDER_CLIPS = 20;
/** Is the speech service set up? Without it the website and the app show no button. */
export const voiceOn = (): boolean => apiConfFrom(process.env) !== null;
/** One count a day for each person, website and app together. */
const within = (staff: boolean) => (id: string) => call<boolean>('rate_check', { p_key: `voice:${id}`, p_limit: staff ? VOICE_DAILY_CAP : CARDHOLDER_CLIPS, p_window: '1 day' }).catch(() => false);
/** A clip of the website: `who` is the person of the session cookie. */
export async function webVoice(req: Request, who: string, staff: boolean): Promise<{ status: number; body: { ok: boolean; text?: string; message?: string } }> {
  const r = await appVoice(req, { who, env: process.env, within: within(staff) });
  return { status: r.status, body: r.body.ok ? { ok: true, text: 'text' in r.body.data ? r.body.data.text : '' } : { ok: false, message: r.body.error } };
}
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
    who, env: process.env, within: within(!!staff)
  });
  if (!r.body.ok) throw new ApiRefusal(r.body.code, r.body.error, r.status);
  return r.body.data;
}
