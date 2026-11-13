'use server';
import { headers } from 'next/headers';
import { call, dbMessage } from '@/lib/db/repo';
import { verifyTurnstile } from '@kit/security/turnstile.ts';
import { env } from '@/lib/server/env';
import { ipHash } from '@/lib/server/session';
import { dailyKey, visitorId } from '../public';
import { queueEmail } from '../mail';
import type { FormState } from '@/components/client';

// Public forms. Each one: honeypot, Turnstile when configured, then one database function that holds the rate limit
// and the rules. Refusals come back in plain words and the form keeps what was typed.
async function guard(fd: FormData): Promise<string | null> {
  if (String(fd.get('website') ?? '') !== '') return 'Something went wrong. Try again.';
  const secret = env.turnstileSecret();
  if (secret && !(await verifyTurnstile({ secret, token: String(fd.get('cf-turnstile-response') ?? '') }))) return 'Tick the check box above the button, then send again.';
  return null;
}
const ctx = async (fd: FormData) => ({ vid: (await visitorId()) ?? (await dailyKey()), ip_key: await ipHash(), path: String(fd.get('path') ?? (await headers()).get('x-path') ?? '/').slice(0, 500) });

export async function leadAction(_: FormState, fd: FormData): Promise<FormState> {
  const bad = await guard(fd);
  if (bad) return { error: bad };
  try {
    const r = await call<{ lead_id: string; created: boolean; email: string }>('lead_capture', { p: {
      ...(await ctx(fd)), email: String(fd.get('email') ?? ''), name: String(fd.get('name') ?? ''), message: String(fd.get('message') ?? ''),
      form: String(fd.get('form') ?? 'contact').slice(0, 40), consent_marketing: fd.get('consent_marketing') === 'on' } });
    if (r.created) await queueEmail('lead_welcome', r.email, { name: String(fd.get('name') ?? '').trim().slice(0, 60) }, `welcome:${r.lead_id}`);
    return { ok: 'Thanks. A person will reply by email. For a faster answer, open the Telegram bot.' };
  } catch (e) { return { error: dbMessage(e) }; }
}

export async function applyAction(_: FormState, fd: FormData): Promise<FormState> {
  const bad = await guard(fd);
  if (bad) return { error: bad };
  try {
    const r = await call<{ created: boolean; title: string; email: string; name?: string }>('job_apply', { p: {
      ip_key: await ipHash(), slug: String(fd.get('slug') ?? ''), name: String(fd.get('name') ?? ''), email: String(fd.get('email') ?? ''),
      telegram: String(fd.get('telegram') ?? ''), link: String(fd.get('link') ?? ''), note: String(fd.get('note') ?? '') } });
    if (r.created) await queueEmail('job_application_received', r.email, { name: r.name, title: r.title });
    return { ok: r.created ? 'Thanks. We have your application and will reply by email.' : 'We already have your application for this role.' };
  } catch (e) { return { error: dbMessage(e) }; }
}

export async function playAction(_: FormState, fd: FormData): Promise<FormState> {
  const bad = await guard(fd);
  if (bad) return { error: bad };
  try {
    const r = await call<{ again: boolean; prize: string; detail: string | null; code: string; email: string }>('game_play', { p: {
      ...(await ctx(fd)), email: String(fd.get('email') ?? ''), consent_marketing: fd.get('consent_marketing') === 'on' } });
    if (!r.again) await queueEmail('game_prize', r.email, { prize: r.prize, detail: r.detail, code: r.code }, `prize:${r.code}`);
    return { ok: `${r.again ? 'You already played. Your prize' : 'You won'}: ${r.prize}. We emailed the code too.`, code: r.code };
  } catch (e) { return { error: dbMessage(e) }; }
}
