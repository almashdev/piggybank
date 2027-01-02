'use server';
import { pageField } from '@almash/kit/track';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { call, dbMessage } from '@/lib/db/repo';
import { CHECK_FAILED, formGuard as guard } from '../form-guard';
import { ipHash } from '@/lib/server/session';
import { dailyKey, visitorId } from '../public';
import { askStatusUpdates } from '../status-updates';
import { queueEmail } from '../mail';
import { refAttach } from '../referral';
import { bookCall, callPath, changeCall } from '../calls';
import type { FormState } from '@/components/client';

// Public forms. Each one: honeypot, Turnstile when configured, then one database function that holds the rate limit
// and the rules. Refusals come back in plain words and the form keeps what was typed.
const ctx = async (fd: FormData) => ({ vid: (await visitorId()) ?? (await dailyKey()), ip_key: await ipHash(), path: pageField(fd.get('path') ?? (await headers()).get('x-path'), 500) ?? '/' });

export async function leadAction(_: FormState, fd: FormData): Promise<FormState> {
  const bad = await guard(fd);
  if (bad) return { error: bad, bot: bad === CHECK_FAILED };
  try {
    const r = await call<{ lead_id: string; created: boolean; email: string }>('lead_capture', { p: {
      ...(await ctx(fd)), email: String(fd.get('email') ?? ''), name: String(fd.get('name') ?? ''), message: String(fd.get('message') ?? ''),
      form: String(fd.get('form') ?? 'contact').slice(0, 40), consent_marketing: fd.get('consent_marketing') === 'on' } });
    if (r.created) await refAttach('lead', r.lead_id);
    if (r.created) await queueEmail('lead_welcome', r.email, {}, `welcome:${r.lead_id}`);
    return { ok: 'Thanks. A person will reply by email. For a faster answer, open the Telegram bot.' };
  } catch (e) { return { error: dbMessage(e) }; }
}

export async function applyAction(_: FormState, fd: FormData): Promise<FormState> {
  const bad = await guard(fd);
  if (bad) return { error: bad, bot: bad === CHECK_FAILED };
  try {
    const r = await call<{ created: boolean; title: string; email: string; name?: string }>('job_apply', { p: {
      ip_key: await ipHash(), slug: String(fd.get('slug') ?? ''), name: String(fd.get('name') ?? ''), email: String(fd.get('email') ?? ''),
      telegram: String(fd.get('telegram') ?? ''), link: String(fd.get('link') ?? ''), note: String(fd.get('note') ?? '') } });
    if (r.created) await queueEmail('job_application_received', r.email, { title: r.title });
    return { ok: r.created ? 'Thanks. We have your application and will reply by email.' : 'We already have your application for this role.' };
  } catch (e) { return { error: dbMessage(e) }; }
}

export async function playAction(_: FormState, fd: FormData): Promise<FormState> {
  const bad = await guard(fd);
  if (bad) return { error: bad, bot: bad === CHECK_FAILED };
  try {
    const r = await call<{ again: boolean; prize: string; detail: string | null; code: string; email: string }>('game_play', { p: {
      ...(await ctx(fd)), email: String(fd.get('email') ?? ''), consent_marketing: fd.get('consent_marketing') === 'on' } });
    if (!r.again) await queueEmail('game_prize', r.email, { prize: r.prize, detail: r.detail, code: r.code }, `prize:${r.code}`);
    return { ok: `${r.again ? 'You already played. Your prize' : 'You won'}: ${r.prize}. We emailed the code too.`, code: r.code, ...(r.again ? {} : { prize: r.prize }) };
  } catch (e) { return { error: dbMessage(e) }; }
}

/** Status updates by email: the address counts only after the link in the first email. The answer never says whether it was on the list. */
export async function statusSubAction(_: FormState, fd: FormData): Promise<FormState> {
  const bad = await guard(fd);
  if (bad) return { error: bad };
  try { return { ok: await askStatusUpdates(String(fd.get('email') ?? '')) }; } catch (e) { return { error: dbMessage(e) }; }
}

/** A call about the licence: the person lands on the private page of the call, and the email carries the same link. */
export async function bookCallAction(_: FormState, fd: FormData): Promise<FormState> {
  const bad = await guard(fd);
  if (bad) return { error: bad, bot: bad === CHECK_FAILED };
  let to: string;
  try {
    const c = await bookCall({ ...(await ctx(fd)), email: String(fd.get('email') ?? ''), name: String(fd.get('name') ?? ''), message: String(fd.get('message') ?? ''), at: String(fd.get('at') ?? ''), tz: String(fd.get('tz') ?? ''), consent_marketing: fd.get('consent_marketing') === 'on' });
    if (c.created) await refAttach('lead', c.lead_id);
    to = callPath(c.id);
  } catch (e) { revalidatePath('/licensing'); return { error: dbMessage(e) }; }   // a time that was just taken leaves the list
  redirect(to);
}
/** The guest moves or cancels the call on its private page. */
export async function changeCallAction(_: FormState, fd: FormData): Promise<FormState> {
  const token = String(fd.get('token') ?? ''), cancel = fd.get('cancel') === '1';
  try {
    const c = await changeCall(token, { cancel, at: String(fd.get('at') ?? '') });
    if (!c) return { error: 'This link is not valid. Open the newest email about your call.' };
    revalidatePath(callPath(c.id));
    return { ok: cancel ? 'Cancelled. We confirm it by email.' : 'Moved. The new time is in your email.' };
  } catch (e) { revalidatePath(`/call/${token}`); return { error: dbMessage(e) }; }
}
