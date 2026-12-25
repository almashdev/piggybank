'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { call, dbMessage } from '@/lib/db/repo';
import { sha256hex } from '@/lib/crypto/enc';
import { holderRecoveryCode } from '@/lib/auth/recovery';
import { ipHash } from '@/lib/server/session';
import { getHolder, hDo, hGet, setHolderCookie, type Holder } from '../account';
import { cardIssuer, ensureAddress, liveRate, pushIssuer } from '../card';
import { addressFrom, sealAddress } from '@/features/card/address';
import { env } from '@/lib/server/env';
import { proveFirst, Refusal } from '../account-security';
import { formGuard } from '../form-guard';
import type { FormState } from '@/components/client';

// Every cardholder card action. The database decides (limits, tiers, the PIN, rate limits); these only carry the form.
async function need(): Promise<Holder> { const h = await getHolder(); if (!h) redirect('/account/sign-in'); return h; }
const PATH = /^\/account(\/[a-z0-9/_-]*)?$/;
const refusal = (e: unknown): FormState => (e instanceof Refusal ? { error: e.message } : (e as { code?: string }).code === 'PB401' ? { error: 'Enter your 6-digit PIN to continue.', code: 'pin' } : { error: dbMessage(e) });
const OPS = new Set(['card_freeze', 'card_unfreeze', 'card_rename', 'card_limits', 'card_controls', 'merchant_block', 'card_new', 'card_delete', 'lost_freeze', 'lost_found', 'lost_gone',
  'pause_set', 'pause_end', 'low_balance', 'pin_set', 'sessions_end', 'session_end', 'email_change_cancel', 'quote_cancel', 'deposit_accept', 'deposit_refund', 'redeem', 'redeem_undo', 'redeem_merch', 'tier_buy',
  'concierge_pay', 'dispute_open', 'dispute_withdraw', 'case_reply', 'support_open', 'not_me', 'leaderboard_set', 'fraud_ok', 'threeds', 'card_activate', 'allow_once', 'card_lock', 'card_category', 'sub_allow',
  'support_send', 'recovery_open', 'vault_pref', 'vault_wait', 'tier_renew', 'wallet_notify', 'concierge_request']);

/** What the card issuer hears at once, so the page shows the result and not "in a minute" (the tick stays the safety net). */
const ISSUER_OPS = new Set(['card_freeze', 'card_unfreeze', 'card_new', 'card_delete', 'card_activate', 'lost_freeze', 'lost_found', 'lost_gone', 'pause_set', 'pause_end', 'not_me', 'fraud_ok', 'threeds', 'allow_once', 'card_controls', 'card_category', 'card_limits', 'merchant_block']);

/** Hidden fields _op, _path, _done; n:x is a number, b:x a boolean; the rest are text. */
function params(fd: FormData): Record<string, unknown> {
  const p: Record<string, unknown> = {};
  for (const [k, raw] of fd.entries()) {
    if (k.startsWith('_') || k.startsWith('$') || typeof raw !== 'string') continue;
    if (k.startsWith('n:')) { if (raw.trim() !== '') p[k.slice(2)] = Number(raw); }
    else if (k.startsWith('b:')) p[k.slice(2)] = raw === 'true' || raw === 'on';
    else p[k] = raw;
  }
  return p;
}
export async function cardAct(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need(), op = String(fd.get('_op') ?? ''), path = String(fd.get('_path') ?? '/account');
  if (!OPS.has(op)) return { error: 'That action is not available.' };
  try {
    const { current, ...p } = params(fd);
    if (op === 'pin_set') await proveFirst(h, { password: String(current ?? '') });
    const r = await hDo<{ ok?: boolean; error?: string; say?: string }>(h, op, p);
    if (r && r.ok === false) return { error: r.error ?? r.say ?? 'That did not work.' };
    if (ISSUER_OPS.has(op)) await pushIssuer();
    if (PATH.test(path)) revalidatePath(path);
    return { ok: String(fd.get('_done') || r?.say || 'Done.') };
  } catch (e) { return refusal(e); }
}

const SETTING_UP = 'Your account is being set up at the card issuer. This takes about a minute. Then ask for the quote again.';
/** A top-up quote: the rate comes from the rate provider here (never from the form), the address is made first. */
export async function quoteAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need(), asset = String(fd.get('asset') ?? ''), sym = asset.split('-')[0]?.toUpperCase() ?? '';
  if (!/^[a-z0-9]{2,10}-[a-z0-9]{2,12}$/.test(asset)) return { error: 'Choose a coin and a network.' };
  const rate = await liveRate(sym);
  if (!rate) return { error: 'We cannot get a rate for that coin right now. Try again in a minute, or pick another coin.' };
  try {
    if (!(await ensureAddress(h.id, asset))) return { error: SETTING_UP };
    // paying for Vault with crypto: the number the person picked is kept for them until the payment lands
    if (fd.has('number')) await hDo(h, 'vault_pref', { number: String(fd.get('number') ?? '') });
    await hDo(h, 'quote_new', { asset, mode: String(fd.get('mode') ?? 'target_usd'), amount: String(fd.get('amount') ?? ''), purpose: String(fd.get('purpose') ?? 'topup'), rate: String(rate.usd), rate_source: rate.source });
  } catch (e) { return refusal(e); }
  revalidatePath('/account/topup');
  return { ok: 'Here is your quote. The rate is locked for 15 minutes.' };
}
export async function quoteConfirmAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need();
  try { await hDo(h, 'quote_confirm', { id: String(fd.get('id') ?? '') }); } catch (e) { return refusal(e); }
  revalidatePath('/account/topup');
  return { ok: 'Your deposit address is below. Send only the coin and network it names.' };
}

export type RevealState = { url?: string; seconds?: number; label?: string; error?: string; code?: string } | null;
/** Card details: the PIN and the limits in the database, then the issuer's own secure view. The number never comes here. */
export async function revealAction(_: RevealState, fd: FormData): Promise<RevealState> {
  const h = await need();
  if (h.view_as) return { error: 'Card details are never shown in a read-only view.' };
  try {
    const r = await hDo<{ ok: boolean; error?: string; card_ref?: string; seconds?: number; label?: string }>(h, 'reveal', { card: String(fd.get('card') ?? ''), pin: String(fd.get('pin') ?? '') });
    if (!r.ok || !r.card_ref) return { error: r.error ?? 'That did not work.' };
    const a = await cardIssuer();
    if (!a) return { error: 'The card service is not connected right now.' };
    const s = await a.createSecureDisplaySession(r.card_ref, { userId: h.id, ttlSeconds: r.seconds ?? 60 });
    if (!s.url) return { error: 'The card issuer cannot show details here yet.' };
    return { url: s.url, seconds: r.seconds ?? 60, label: r.label };
  } catch (e) { const x = refusal(e); return { error: x?.error, code: x?.code }; }
}

export async function recoveryCodesAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need();
  try {
    await proveFirst(h, { password: String(fd.get('current') ?? '') });
    const r = await hDo<{ ok: boolean; error?: string; codes?: string[]; name?: string }>(h, 'recovery_new', { pin: String(fd.get('pin') ?? '') });
    if (!r.ok || !r.codes) return { error: r.error ?? 'That did not work.' };
    return { ok: `Your 10 recovery codes for the account ${r.name ?? 'you use here'}. Each works once. Save them with that name somewhere safe now; they are not shown again:`, secret: r.codes.join('\n') };
  } catch (e) { return refusal(e); }
}

/** The page behind a bot's "confirm on the website" link. */
export async function confirmRunAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need(), t = String(fd.get('t') ?? '');
  if (!/^[0-9a-f]{36}$/.test(t)) return { error: 'This link does not work. Start again in the bot.' };
  try {
    const r = await call<{ ok?: boolean; error?: string; say?: string }>('ch_confirm_run', { p_sid: h.sid, p_token_hash: sha256hex(t), p_pin: String(fd.get('pin') ?? '') });
    if (r?.ok === false) return { error: r.error ?? r.say ?? 'That did not work.' };
    return { ok: r?.say ?? 'Done. You can go back to Telegram.' };
  } catch (e) { return refusal(e); }
}

/** Recovery sign-in, when the Telegram account is lost. */
export async function recoverAction(_: FormState, fd: FormData): Promise<FormState> {
  const bad = await formGuard(fd);
  if (bad) return { error: bad };
  const code = holderRecoveryCode(String(fd.get('code') ?? ''));
  if (!code) return { error: 'Check the recovery code. It looks like ab12c-34de5-67f89-0ab12.' };
  const sid = await call<string | null>('ch_recovery_sign_in', { p_code_hash: sha256hex(code), p_ip_key: await ipHash(), p_who: String(fd.get('who') ?? '') }).catch(() => null);
  if (!sid) return { error: 'That account and code do not match. Each code works once.' };
  await setHolderCookie(sid, 86400);
  redirect('/account/security?recovered=1');
}

/** The physical card order: the address is sealed here (never stored open), then the database decides (one order at a
 *  time, the country list, the price from the balance, the Vault number). */
export async function physicalAction(_: FormState, fd: FormData): Promise<FormState> {
  const h = await need();
  if (h.view_as) return { error: 'This is a read-only view. Nothing was changed.' };
  const f = Object.fromEntries([...fd.entries()].filter(([, v]) => typeof v === 'string')) as Record<string, string>;
  const a = addressFrom(f);
  if ('error' in a) return { error: a.error };
  try {
    const r = await hDo<{ ok?: boolean; error?: string; say?: string }>(h, 'physical_order', { country: a.country, address: sealAddress(env.keyEnc(), h.id, a), ...(f.number ? { number: Number(f.number) } : {}), ...(f.pin ? { pin: f.pin } : {}) });
    if (r?.ok === false) return { error: r.error ?? 'That did not work.' };
    revalidatePath('/account/cards/physical');
    return { ok: r?.say ?? 'Ordered.' };
  } catch (e) { return refusal(e); }
}

export type CheckState = { works?: boolean; say?: string; action?: string; error?: string } | null;
/** Will it work? The check a real payment gets, with nothing written (app._op_will_it_work). */
export async function willItWorkAction(_: CheckState, fd: FormData): Promise<CheckState> {
  const h = await need();
  try { return await hGet<NonNullable<CheckState>>(h, 'will_it_work', params(fd)); } catch (e) { return { error: dbMessage(e) }; }
}
export type PayPreview = { say?: string; total_cents?: number; points?: number; points_cents?: number; cash_cents?: number; error?: string } | null;
/** What a concierge order costs with the points chosen, before anything is paid. */
export async function conciergePreviewAction(id: string, points: number): Promise<PayPreview> {
  const h = await need();
  try { return await hDo<NonNullable<PayPreview>>(h, 'concierge_pay', { id, points, preview: true }); } catch (e) { return { error: dbMessage(e) }; }
}
