'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { call, dbMessage } from '@/lib/db/repo';
import { getHolder } from '../account';
import { cancelConcierge } from '../concierge';
import { queueEmail } from '../mail';
import type { FormState } from '@/components/client';

async function need() { const h = await getHolder(); if (!h) redirect('/account/sign-in'); return h; }
const run = async (path: string, ok: string, f: (sid: string) => Promise<unknown>): Promise<FormState> => {
  const h = await need();
  try { await f(h.sid); } catch (e) { return { error: dbMessage(e) }; }
  revalidatePath(path);
  return { ok };
};
const C = '/account/concierge', B = '/account/business';

/** Ask for an offer: the kind of service, dates and budget are optional; `again` repeats an earlier order. */
export const requestOfferAction = async (_: FormState, fd: FormData) => run(C, 'Request sent. The business will answer with a price.', async (sid) => {
  const p: Record<string, string> = {};
  for (const k of ['offer', 'category', 'from', 'to', 'budget', 'note', 'again']) { const v = fd.get(k); if (typeof v === 'string' && v.trim()) p[k] = v.trim(); }
  await call('ch_do', { p_sid: sid, p_op: 'concierge_request', p });
});
export const cancelRequestAction = async (_: FormState, fd: FormData) => run(C, 'Cancelled.', (sid) => cancelConcierge(sid, String(fd.get('request'))));
/** Test chain only (payments_mode fake): pretend the transfer was sent. The database refuses this in live mode. */
export const fakePayAction = async (_: FormState, fd: FormData) => run(C, 'Test payment sent. It confirms over the next minutes.', (sid) => call('fake_pay', { p_sid: sid, p_request: String(fd.get('request')), p_amount: fd.get('amount') ? Number(fd.get('amount')) : null }));
export const bizOfferAction = async (_: FormState, fd: FormData) => run(B, 'Saved.', (sid) => call('biz_offer_save', { p_sid: sid, p: { id: String(fd.get('id') ?? ''), business_id: String(fd.get('business_id') ?? ''), title: String(fd.get('title') ?? ''), summary: String(fd.get('summary') ?? ''), ...(fd.has('active') ? { active: fd.get('active') === 'true' } : {}) } }));
export const bizDeclineAction = async (_: FormState, fd: FormData) => run(B, 'Declined. The cardholder is told.', (sid) => call('biz_answer', { p_sid: sid, p: { request: String(fd.get('request')), kind: 'decline', text: String(fd.get('text') ?? '') } }));
export const bizAskAction = async (_: FormState, fd: FormData) => run(B, 'Question sent. You get an email when it is answered.', (sid) => call('biz_answer', { p_sid: sid, p: { request: String(fd.get('request')), kind: 'ask', text: String(fd.get('text') ?? '') } }));
export const answerAction = async (_: FormState, fd: FormData) => run(C, 'Answer sent. The business comes back with a price.', (sid) => call('ch_do', { p_sid: sid, p_op: 'concierge_answer', p: { id: String(fd.get('request')), text: String(fd.get('text') ?? '') } }));
export const bizQuoteAction = async (_: FormState, fd: FormData) => run(B, 'Quote sent to the cardholder.', async (sid) => {
  const [token, network] = String(fd.get('route') ?? '/').split('/');
  const amount = Number(fd.get('amount'));
  if (amount > 1_000_000) throw Object.assign(new Error('That price is above 1,000,000. Check the amount.'), { code: '22023' });
  if (!Number.isFinite(amount)) throw Object.assign(new Error('Enter an amount above zero.'), { code: '22023' });
  const q = await call<{ email: string | null; pay_amount: string; token: string; network: string; offer: string; business_id?: string }>('biz_quote', { p_sid: sid, p_request: String(fd.get('request')), p_amount: amount, p_token: token, p_network: network });
  // a person who joined in Telegram has no email address: the database sends the price to the chat
  if (q.email) await queueEmail('concierge_quote', q.email, { offer: q.offer, amount: `${q.pay_amount} ${q.token}`, network: q.network }, undefined, q.business_id);
});
export const promoAction = async (_: FormState, fd: FormData) => run(C, 'Code added. The discount is taken off when the business sends its price.', (sid) => call('cg_promo_apply', { p_sid: sid, p_request: String(fd.get('request')), p_code: String(fd.get('code') ?? '') }));
export const reviewAction = async (_: FormState, fd: FormData) => run(C, 'Thank you. A person reads every review before it is shown.', (sid) => call('ch_review_save', { p_sid: sid, p_request: String(fd.get('request')), p_rating: Number(fd.get('rating')), p_body: String(fd.get('body') ?? '') }));
