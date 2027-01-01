// The customer portal client and its pure helpers (no React Native import, so node --test runs it). Server contract:
// src/server/mobile-account.ts in the site. Every read and write is the one the site's account page makes.
import type { Answer } from '@almash/kit/native-app/api-core';
import { PAY_WORD } from './words.ts';

type Client = { post: <T>(path: string, body?: unknown) => Promise<Answer<T>> };
export type Said = { say: string };

// ---- formats: the same as the site's src/features/card/format.ts
export const usd = (cents: number | string | null | undefined): string => {
  const c = Number(cents ?? 0);
  const [i, f] = (Math.abs(c) / 100).toFixed(2).split('.');
  return `${c < 0 ? '-' : ''}$${i!.replace(/\B(?=(\d{3})+(?!\d))/g, ',')}.${f}`;
};
export const pts = (n: number | string | null | undefined): string => String(Math.round(Number(n ?? 0))).replace(/\B(?=(\d{3})+(?!\d))/g, ',');
export const pct = (bps: number): string => `${Number((bps / 100).toFixed(2))}%`;
const T = 'America/Toronto';
export const day = (iso: string | null | undefined): string => (iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: T, month: 'short', day: 'numeric', year: 'numeric' }) : '');
/** "December 26, 2026", as the site writes a day (src/lib/dates.ts there). */
export const longDay = (iso: string | null | undefined): string => (iso ? new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00Z` : iso).toLocaleDateString('en-US', { timeZone: T, month: 'long', day: 'numeric', year: 'numeric' }) : '');
export const at = (iso: string | null | undefined): string => (iso ? new Date(iso).toLocaleString('en-CA', { timeZone: T, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '');
export const label = (s: string | null | undefined): string => (s ? s.replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase()) : '');
export const future = (iso: string | null | undefined, now = Date.now()): boolean => !!iso && Date.parse(iso) > now;
/** Minutes and seconds left until a time, or null once it has passed. */
export function left(until: string, now = Date.now()): string | null {
  const s = Math.max(0, Math.floor((Date.parse(until) - now) / 1000));
  return s === 0 ? null : `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
export const pinOk = (p: string) => /^[0-9]{6}$/.test(p);
/** A share of a goal, 0 to 100. */
export const share = (value: number, max: number) => (max > 0 ? Math.min(100, Math.round((value / max) * 100)) : 100);
export const MONTHS = (n: number, from = new Date()): string[] => { const [y, m] = today(from).split('-').map(Number) as [number, number]; return Array.from({ length: n }, (_, i) => new Date(Date.UTC(y, m - 1 - i, 1)).toISOString().slice(0, 7)); };
/** The site's networkName: trc20 is written TRC20, solana is Solana. */
export const networkName = (n: string | null | undefined): string => (!n ? '' : /\d/.test(n) || n.length <= 3 ? n.toUpperCase() : n.replace(/^./, (x) => x.toUpperCase()));
export const REASONS: Array<[string, string]> = [['not_me', 'I did not make this payment'], ['not_received', 'I did not get what I paid for'], ['not_as_described', 'It was not as described'], ['double_charge', 'I was charged twice'], ['wrong_amount', 'The amount is wrong'], ['cancelled_subscription', 'I cancelled, but was still charged']];
export const PRESETS: Array<[string, string, number[]]> = [['gambling', 'Gambling', [7995, 7800, 7801, 7802]], ['adult', 'Adult', [5967, 7273, 7841]], ['crypto', 'Crypto exchanges', [6051, 6211]], ['subscriptions', 'Subscriptions and digital', [5968, 4899, 5815, 5816, 5817, 5818]]];

// ---- shapes (the same JSON the site's pages read)
export interface CardJson { id: string; kind: string; design: string; colour: string; nickname: string; last4: string | null; label: string; exp: string | null; status: string; frozen_by: string | null;
  per_tx_usd: number | null; daily_usd: number | null; monthly_usd: number | null; online: boolean; in_store: boolean; contactless: boolean; atm: boolean; foreign: boolean;
  blocked_mccs: number[]; blocked_merchants: string[]; blocked_cats: string[]; blocked_names: Array<{ id: string; name: string }>; lock_on: boolean; lock_merchant: string | null; lock_until: string | null; vault_number: number | null; spent_today: number; spent_month: number }
export interface TxJson { id: string; at: string; settled_at: string | null; kind: string; status: string; merchant: string; merchant_id: string | null; mcc: number | null; category: string; amount_cents: number;
  currency: string; refunded_cents: number; card: string | null; card_id: string | null; decline_code: string | null; merchant_blocked?: boolean; decline: { reason: string; fix: string; action: string } | null; points: number;
  dispute: { id: string; status: string } | null; dispute_until: string | null }
export interface Home { balance_cents: number; pending_cents: number; points_available: number; points_pending: number; points_value_cents: number; points_min: number; tier: string; tier_name: string; tier_rate: number;
  spend_90d_cents: number; next_tier: string | null; next_tier_name: string | null; next_tier_cents: number | null; grace_until: string | null; cards: CardJson[]; recent: TxJson[]; open_cases: number;
  restricted: boolean; pause_until: string | null; pin_set: boolean; recovery_left: number; email: string | null; telegram: boolean; fee_bps: number; funded?: boolean;
  threeds: Array<{ id: string; merchant: string; cents: number; expires_at: string }>; deposit: { amount: string; confirmations: number; needed: number; status: string } | null }
export interface Cards { cards: CardJson[]; tier: { name: string; virtual_max: number; disposable: boolean; tx_usd: number; day_usd: number; month_usd: number }; pause_until: string | null; physical_usd: number;
  restricted: boolean; wallet_notify: boolean; wallets_on: boolean; categories: string[]; pin_set: boolean; shipments: Record<string, { status: string; tracking: string | null }> }
export interface Spend { month: string; total_cents: number; previous_cents: number; count: number; categories: Array<{ category: string; cents: number; previous_cents: number }>; merchants: Array<{ merchant: string; cents: number; count: number }>; months: Array<{ month: string; cents: number }>; fee_year: string; fees_year_cents: number }
export interface Sub { merchant_id: string; merchant: string; times: number; last_cents: number; before_cents: number | null; last_at: string; next_at: string; yearly: boolean; card_id: string | null; card: string | null; blocked: boolean; in_pause: boolean }
export interface Subs { pause_until: string | null; balance_cents: number; month_cents: number; year_cents: number; next_7d_cents: number; rows: Sub[] }
export interface Check { works?: boolean; say?: string; action?: string }
export interface Txs { total: number; rows: TxJson[]; categories: string[] }
export interface Asset { id: string; symbol: string; network: string; network_label: string; decimals: number; min: string; confirmations: number; eta: string; maintenance: string | null }
export interface Quote { id: string; asset: string; symbol: string; network: string; mode: string; purpose: string; send: string; rate: string; rate_source: string; gross_cents: number; fee_bps: number; fee_cents: number; net_cents: number; expires_at: string; status: string; address: string | null; warning: string }
export interface Dep { id: string; asset: string; symbol: string; network: string; amount: string; confirmations: number; needed: number; status: string; net_cents: number | null; fee_cents: number | null; at: string; eta: string }
export interface Funding { fee_bps: number; lock_min: number; assets: Asset[]; quotes: Quote[]; deposits: Dep[] }
export interface Rewards { available: number; pending: number; value_cents: number; min: number; point_cents: number; concierge_x: number; merch_x: number; hold: string | null; unlock_days: number; rate: number;
  lots: Array<{ id: number; source: string; pts: number; state: string; available_at: string | null; at: string; merchant: string | null }>; moves: Array<{ delta: number; kind: string; at: string; note: string | null }>;
  redemptions: Array<{ id: string; kind: string; points: number; value_cents: number; status: string; undo_until: string | null; at: string; item: string | null }> }
export interface TierRow { key: string; name: string; rank: number; design: string; rate: number; cap: number | null; referral_bps: number; day_usd: number; month_usd: number; qualify_cents: number; price_cents: number | null; term_days: number | null; one_time: boolean; virtual_max: number; disposable: boolean; support_hours: number; perks: string }
export interface Tier { tier: string; source: string; paid_until: string | null; grace_until: string | null; renew_from: string | null; vault_pref: number | null; waitlist: number; spend_90d_cents: number; vault_left: number; vault_free: number[]; my_vault: { number: number; status: string } | null; balance_cents: number; fee_bps: number; tiers: TierRow[] }
export interface Refer { code: string; bps: number; active_usd: number; invited: number; active: number; month_cents: number; lifetime_cents: number; pending_cents: number; people: Array<{ alias: string; active: boolean; earned_cents: number }>; payouts: Array<{ cents: number; status: string; due_at: string; paid_at: string | null }> }
export interface Board { month: string; on: boolean; name: string | null; me: { rank: number; active: number; earned: string } | null; prizes: string; rows: Array<{ rank: number; name: string; active: number; earned: string; avatar: number; me: boolean }> }
export interface Security { pin_set: boolean; pin_locked_until: string | null; recovery_left: number; last_sign_in_at: string | null; money_out_hold_until: string | null; telegram: boolean; email: string | null; low_balance_usd: number; code_name: string; email_change: { to: string; at: string } | null; reveals: Array<{ ok: boolean; at: string }> }
export interface Sess { id: string; device: string; place: string | null; created_at: string; last_seen_at: string; current: boolean }
export interface Thread { hours: number; waiting_since: string | null; reply_by: string | null; messages: Array<{ at: string; who: 'you' | 'us' | 'system'; body: string; by: string | null; case: string | null; case_id: string | null; photos: Array<{ id: string; type: string }> }> }
export interface Case { id: string; number: string; type: string; reason: string; restricted: string; needs: string; status: string; first_reply_due: string; decision_due: string; first_reply_at: string | null; decision: string | null; outcome: string | null; return_cents: number | null; return_status: string; created_at: string; messages: Array<{ author: string; body: string; at: string; name: string | null }> }
export interface Disp { id: string; number: number; reason: string; status: string; amount_cents: number; deadline_at: string; created_at: string; merchant: string; files: number; events: Array<{ status: string; note: string; at: string }> }
export interface Ev { id: string; label: string; type: string; bytes: number; at: string }
export interface Physical { tier: string; design: string; fee_cents: number; balance_cents: number; countries: string[]; vault_number: number | null; vault_free: number[]; open: { status: string; country: string; tracking: string | null; at: string; card: string } | null }
export interface Offer { id: string; title: string; summary: string; business: string }
export interface Req { id: string; status: string; created_at: string; note: string | null; category: string | null; date_from: string | null; date_to: string | null; budget: string | null; offer_id: string; paid_from: string | null; paid_cents: number | null; paid_points: number | null; offer: string; business: string; amount: string | null; token: string | null; network: string | null; pay_amount: string | null; address: string | null; expires_at: string | null; confirmations: number | null; who: string | null;
  price: string | null; discount: string | null; promo_code: string | null; tax_label: string | null; tax_rate: string | null; tax_amount: string | null; tax_included: boolean | null; invoice_id: string | null; reviewed: boolean;
  decline_reason?: string | null; asks?: Array<{ id: number; question: string; asked_at: string; answer: string | null; answered_at: string | null }> }
export interface Concierge { offers: Offer[]; mine: Req[]; on: boolean; mode: string; reviews_on: boolean }
export interface Business { home: { businesses: Array<{ id: string; slug: string; name: string }>; offers: Array<{ id: string; business_id: string; title: string; summary: string; active: boolean }>; requests: Array<Req & { details?: string }>; routes: string[] };
  invoices: Array<{ id: string; number: string; issued_at: string; buyer: string | null; description: string; total: string; token: string }>;
  /** Worked out by the site; an older one does not send it. */
  sales?: Array<{ month: string; label: string; orders: number; totals: string }> }
/** A deletion that was asked for: the day it happens and what is in the way. due_at is null while nobody asked. */
export interface DeleteState { asked_at: string | null; due_at: string | null; days: number; blockers: string[]; points: number }
export interface Invoice { id: string; number: string; issued_at: string; seller: string; legal_entity: string | null; buyer: string | null; refunded_at?: string | null; description: string; price: string; discount: string; promo_code: string | null;
  tax_label: string | null; tax_rate: string | null; tax_amount: string; tax_included: boolean; total: string; paid: string; token: string; network: string; txid: string | null }
export interface SignInSettings { email: string | null; has_password: boolean; telegram: boolean; options: { password: boolean; telegram: boolean }; view_as: boolean; proof: ProofNeed }
/** What a change of the sign-in settings asks for first: the PIN, else the password, else a sign-in of the last minutes. */
export type ProofNeed = 'pin' | 'password' | 'fresh' | null
export interface File64 { name: string; type: string; data?: string; text?: string }
export interface Confirm { op: string; summary: string; expires_at: string }
export type Session = { token: string; expires_in_days: number };
/** Details to check or fix (REQ-029): the account's own and each business this person runs. */
export interface CheckIssue { key: string; severity: string; message: string; fix: string }
export interface DataChecks { mine: CheckIssue[]; businesses: Array<{ id: string; name: string; issues: CheckIssue[] }> }
/** The lines the account home shows: who, then must fix or please check, the message and the fix. */
export const checkLines = (d: DataChecks | null, pinSet = true): Array<{ key: string; blocking: boolean; text: string }> => !d ? [] : [
  // the account home already asks for the PIN in its own line
  ...d.mine.filter((i) => pinSet || !/\bPIN\b/.test(i.message)).map((i) => ({ key: `me:${i.key}`, blocking: i.severity === 'blocking', text: `${i.severity === 'blocking' ? 'Must fix' : 'Please check'}: ${i.message} ${i.fix}` })),
  ...d.businesses.flatMap((b) => b.issues.map((i) => ({ key: `${b.id}:${i.key}`, blocking: i.severity === 'blocking', text: `${b.name}: ${i.message} ${i.fix}` })))];

export function createAccount(c: Client) {
  const get = <T>(op: string, p: Record<string, unknown> = {}) => c.post<T>('/account/read', { op, p });
  const act = (op: string, p: Record<string, unknown> = {}) => c.post<Said>('/account/act', { op, p });
  return {
    home: () => get<Home>('home'), dataChecks: () => get<DataChecks>('data_checks'), cards: () => get<Cards>('cards'), funding: () => get<Funding>('funding'), spend: (month = '') => get<Spend>('spend', month ? { month: `${month}-01` } : {}), subscriptions: () => get<Subs>('subscriptions'), thread: () => get<Thread>('thread'), sessions: () => get<Sess[]>('sessions_list'),
    since: async () => { const r = await get<{ since: string }>('statement'); return r.ok ? r.data.since : null; }, willItWork: (p: { card: string; amount: string; category: string; channel: string }) => get<Check>('will_it_work', p),
    txs: (p: { q?: string; status?: string; category?: string; card?: string; from?: string; to?: string; page?: number }) => get<Txs>('txs', { q: p.q ?? '', status: p.status ?? '', category: p.category ?? '', from: p.from ?? '', to: p.to ?? '', ...(p.card ? { card: p.card } : {}), limit: 50, offset: (Math.max(p.page ?? 1, 1) - 1) * 50 }),
    tx: (id: string) => get<TxJson | null>('tx', { tx: id }), rewards: () => get<Rewards>('rewards'), tier: () => get<Tier>('tier'), referral: () => c.post<{ d: Refer; b: Board; link: string }>('/account/referral', {}),
    security: () => get<Security>('security'), cases: () => get<Case[]>('cases'), disputes: () => get<Disp[]>('disputes'), evidence: (id: string) => get<Ev[]>('dispute_evidence', { id }), physical: () => get<Physical>('physical'),
    act,
    quote: (b: { asset: string; mode: string; amount: string; purpose: string; number?: string }) => c.post<Said>('/account/quote', b),
    quoteConfirm: (id: string) => c.post<Said>('/account/quote/confirm', { id }),
    reveal: (card: string, pin: string) => c.post<{ url: string; seconds: number; label: string }>('/account/reveal', { card, pin }),
    recoveryCodes: (proof: Record<string, string>) => c.post<{ codes: string[]; name: string }>('/account/recovery', proof),
    pinResetStart: () => c.post<Said>('/account/pin-reset/start', {}), pinResetFinish: (b: { token?: string; code?: string; new_pin: string }) => c.post<Said>('/account/pin-reset/finish', b),
    physicalOrder: (b: Record<string, string>) => c.post<Said>('/account/physical', b),
    confirmGet: (t: string) => c.post<Confirm | null>('/account/confirm/get', { t }),
    confirmRun: (t: string, pin: string) => c.post<Said>('/account/confirm/run', { t, pin }),
    evidenceFile: (id: string) => c.post<File64>('/account/evidence/file', { id }),
    /** A month (2026-12) or a whole year (2026). */
    statement: (when: string, format: 'csv' | 'pdf') => c.post<File64>('/account/statement', { [when.length === 4 ? 'year' : 'month']: when, format }),
    supportFile: (id: string) => c.post<{ type: string; data: string }>('/account/support/file', { id }),
    deleteAccount: () => c.post<Said>('/account/delete', {}),
    deleteState: () => c.post<DeleteState>('/account/delete/state', {}),
    deleteCancel: () => c.post<Said>('/account/delete/cancel', {}),
    concierge: () => c.post<Concierge>('/account/concierge', {}),
    conciergeAct: (b: Record<string, unknown>) => c.post<Said>('/account/concierge/act', b),
    business: () => c.post<Business>('/account/business', {}),
    businessInvoice: (id: string) => c.post<File64>('/account/business/invoice', { id }),
    businessAct: (b: Record<string, unknown>) => c.post<Said>('/account/business/act', b),
    invoice: (id: string) => c.post<Invoice>('/account/invoice', { id }),
    settings: () => c.post<SignInSettings>('/account/settings', {}),
    settingsAct: (b: Record<string, unknown>) => c.post<Said & { url?: string }>('/account/settings/act', b),
    authOptions: () => c.post<{ open: boolean; password: boolean; telegram: boolean }>('/auth/options', {}),
    passwordSignIn: (email: string, password: string) => c.post<Session>('/auth/password', { email, password }),
    recover: (who: string, code: string) => c.post<Session>('/auth/recover', { who, code }),
    tgStart: () => c.post<{ url: string; code: string; secret: string }>('/auth/tg/start', {}),
    tgFinish: (secret: string) => c.post<Session>('/auth/tg/finish', { secret })
  };
}
export type AccountApi = ReturnType<typeof createAccount>;

/** The site's evidence limits (JPEG, PNG or PDF, setting card_evidence_max_mb, default 10); the server checks the bytes again. */
export const EVIDENCE_MAX_MB = 10;
export interface Limits { files: number; mb: number }
export function evidenceCheck(f: { name?: string | null; mimeType?: string | null; size?: number | null }, maxMb = EVIDENCE_MAX_MB): string | null {
  const t = (f.mimeType ?? '').toLowerCase(), n = (f.name ?? '').toLowerCase();
  const typeOk = ['image/jpeg', 'image/png', 'application/pdf'].includes(t) || (!t && /\.(jpe?g|png|pdf)$/.test(n));
  if (!typeOk) return 'Choose a JPEG, PNG or PDF file.';
  if (!f.size) return 'Choose a file first.';
  if (f.size > maxMb * 1048576) return `The file is larger than ${maxMb} MB.`;
  return null;
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
/** Base64 text to bytes (no global atob needed). */
export function fromBase64(s: string): Uint8Array {
  const clean = s.replace(/[^A-Za-z0-9+/]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let n = 0, bits = 0, acc = 0;
  for (const ch of clean) { acc = (acc << 6) | B64.indexOf(ch); bits += 6; if (bits >= 8) { bits -= 8; out[n++] = (acc >> bits) & 255; acc &= (1 << bits) - 1; } }
  return out.subarray(0, n);
}

/** The filters a link to Payments carries, read as the site reads them: a value the database cannot read is left out. */
export function txFilter(link: string): Record<string, string> {
  const q = new URLSearchParams(link.split('#')[0]!.split('?')[1] ?? ''), out: Record<string, string> = {};
  for (const k of ['q', 'status', 'category', 'from', 'to', 'card']) {
    const v = (q.get(k) ?? '').trim().slice(0, 80);
    if (v && !((k === 'from' || k === 'to') && !/^20\d{2}-\d{2}-\d{2}$/.test(v)) && !(k === 'card' && !/^[0-9a-f-]{36}$/.test(v))) out[k] = v;
  }
  return out;
}
// The colours of the kinds of shop: the five biggest and "Everything else", as the site's src/features/card/share.ts (a test keeps them equal).
const COLOURS = ['#e0368a', '#c98500', '#3987e5', '#199e70', '#9085e9'], REST = '#6b6880';
export function kinds(cats: Spend['categories']): Array<{ name: string; cents: number; before: number; colour: string }> {
  const big = cats.slice(0, cats.length === 6 ? 6 : 5), rest = cats.slice(big.length);
  const parts = big.map((c, i) => ({ name: c.category, cents: c.cents, before: c.previous_cents, colour: COLOURS[i] ?? REST }));
  if (rest.length) parts.push({ name: 'Everything else', cents: rest.reduce((a, c) => a + c.cents, 0), before: rest.reduce((a, c) => a + c.previous_cents, 0), colour: REST });
  return parts;
}

/** The native screen for a site link in an update ("/account/cases"), or null when the link has no screen of its own. */
export function screenFor(link: string): { name: string; params: Record<string, string> } | null {
  const p = link.split(/[?#]/)[0]!.replace(/\/$/, '');
  const fixed: Record<string, string> = { '/account/cards': 'AccountCards', '/account/cards/physical': 'AccountCardsPhysical', '/account/topup': 'AccountTopup', '/account/rewards': 'AccountRewards', '/account/tier': 'AccountTier',
    '/account/referral': 'AccountReferral', '/account/cases': 'AccountCases', '/account/security': 'AccountSecurity', '/account/settings': 'Settings', '/account/delete': 'AccountDelete', '/account/spending': 'AccountSpending', '/account/subscriptions': 'AccountSubscriptions', '/account/security/pin': 'AccountPinReset', '/account/concierge': 'AccountConcierge', '/account/business': 'AccountBusiness', '/account/updates': 'Updates', '/account/support': 'Support' };
  if (p === '/account/topup' && /[?&](purpose|for)=(tier_[a-z]+)/.test(link)) return { name: 'AccountTopup', params: { purpose: /[?&](?:purpose|for)=(tier_[a-z]+)/.exec(link)![1]! } };
  const pin = /^\/account\/security\/pin$/.test(p) ? /[?&]t=([A-Za-z0-9_-]{20,80})(?:[&#]|$)/.exec(link) : null; if (pin) return { name: 'AccountPinReset', params: { t: pin[1]! } };
  if (p === '/account/transactions') return { name: 'AccountTransactions', params: txFilter(link) };
  const m = p === '/account/spending' ? /[?&]month=(20\d{2}-(?:0[1-9]|1[0-2]))(?:[&#]|$)/.exec(link) : null; if (m) return { name: 'AccountSpending', params: { month: m[1]! } };
  if (fixed[p]) return { name: fixed[p]!, params: {} };
  const t = /^\/account\/transactions\/([0-9a-f-]{36})$/.exec(p); if (t) return { name: 'AccountTransactionsItem', params: { id: t[1]! } };
  const r = /^\/account\/cards\/([0-9a-f-]{36})\/reveal$/.exec(p); if (r) return { name: 'AccountCardsItemReveal', params: { id: r[1]! } };
  const i = /^\/account\/invoices\/([0-9a-f-]{36})$/.exec(p); if (i) return { name: 'AccountInvoicesItem', params: { id: i[1]! } };
  return null;
}

/** The tab of the My card portal a screen belongs to, and whether it is that tab's own first screen. */
export function accountTab(name: string): { tab: 'card' | 'activity' | 'concierge' | 'updates' | 'more'; root: boolean } {
  if (name === 'AccountTransactions') return { tab: 'activity', root: true };
  if (['AccountTransactionsItem', 'AccountSpending', 'AccountSubscriptions'].includes(name)) return { tab: 'activity', root: false };
  if (name === 'AccountConcierge') return { tab: 'concierge', root: true };
  if (name === 'AccountInvoicesItem') return { tab: 'concierge', root: false };
  if (name === 'Updates') return { tab: 'updates', root: true };
  if (['AccountCards', 'AccountCardsPhysical', 'AccountCardsItemReveal', 'AccountTopup', 'AccountConfirm'].includes(name)) return { tab: 'card', root: false };
  return { tab: 'more', root: false };
}
/** Payments under their day, newest first, as the bank apps do. */
export function byDay<T extends { at: string }>(rows: T[]): Array<{ day: string; rows: T[] }> {
  const out: Array<{ day: string; rows: T[] }> = [];
  for (const r of rows) { const d = day(r.at); const last = out[out.length - 1]; if (last?.day === d) last.rows.push(r); else out.push({ day: d, rows: [r] }); }
  return out;
}
/** What a payment's state says beside its amount. A declined payment took no money, so it is never written like one that did. */
export const txState = (t: Pick<TxJson, 'status' | 'refunded_cents'>): { text: string; tone?: 'ok' | 'bad' | 'warn' } =>
  t.status === 'declined' ? { text: PAY_WORD.declined!, tone: 'bad' } : t.status === 'pending' ? { text: PAY_WORD.pending!, tone: 'warn' } : t.status === 'settled' && t.refunded_cents > 0 ? { text: PAY_WORD.refunded!, tone: 'ok' } : { text: PAY_WORD[t.status] ?? label(t.status) };
/** The card exists and can be used: not one still being made or still in the post. */
export const made = (status: string): boolean => !['pending_issue', 'pending_ship', 'shipped'].includes(status);
/** "1 point per dollar" or "1.5 points per dollar". */
export const perDollar = (n: number | string): string => `${n} ${Number(n) === 1 ? 'point' : 'points'} per dollar`;
/** The time of a saved copy, in the phone's own time: "14:05", or the day too when it is older. */
export function savedAt(iso: string, now = new Date()): string {
  const d = new Date(iso), t = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  return d.toDateString() === now.toDateString() ? t : `${d.toLocaleDateString('en-CA', { month: 'short', day: 'numeric' })}, ${t}`;
}
/** About how much lands on the card for an amount of dollars sent, after the one fee. The quote gives the exact sum. */
export const afterFee = (usdSent: number, feeBps: number): number => Math.floor(usdSent * 100 * (1 - feeBps / 10_000));
export const grossFor = (usdOnCard: number, feeBps: number): number => Math.ceil((usdOnCard * 100) / (1 - feeBps / 10_000));
/** Several reads for one screen: all of them, or the first refusal. */
export async function all<T extends unknown[]>(...asks: { [K in keyof T]: Promise<Answer<T[K]>> }): Promise<Answer<T>> {
  const got = await Promise.all(asks as Array<Promise<Answer<unknown>>>), bad = got.find((r) => !r.ok);
  return bad && !bad.ok ? bad : { ok: true, data: got.map((r) => (r.ok ? r.data : null)) as T };
}
// ---- points and dollars: the same sums as the site's src/features/card/points.ts and the database
export const pointsValue = (points: number, pointCents: number): number => Math.floor(Math.round(points * pointCents * 1e6) / 1e6);
export const pointsFor = (cents: number, pointCents: number): number => Math.ceil(Math.round((cents / pointCents) * 1e6) / 1e6);
/** A payment this size or larger asks for the PIN (the database decides; the app only shows the field). */
export const needsPin = (cents: number): boolean => cents > 50_000;
/** What a statement can be asked for: every month since the account began, then the whole years. */
export function statementChoices(since: string | null, now = new Date()): string[] {
  const months = MONTHS(60, now).filter((m, i) => i === 0 || (!!since && m >= since));
  return [...months, ...[...new Set(months.map((m) => m.slice(0, 4)))]];
}
/** This month's spend beside the one before. */
export const spendChange = (now: number, before: number): string => (before === 0 ? (now ? 'New this month' : '') : now === before ? 'Same as the month before' : `${usd(Math.abs(now - before))} ${now > before ? 'more' : 'less'} than the month before`);
/** A decline that came from the person's own rule, in the last day: it can be let through once. */
export const canAllowOnce = (t: Pick<TxJson, 'decline_code' | 'at'>, now = Date.now()): boolean => ['mcc_blocked_user', 'merchant_blocked', 'limit_exceeded', 'channel_disabled'].includes(t.decline_code ?? '') && now - Date.parse(t.at) < 86_400_000;
export const today = (now = new Date()): string => now.toLocaleDateString('en-CA', { timeZone: T });

// ---- concierge requests: the kinds, and coins worth one dollar (their quotes can be paid from the balance)
export const CATS: Array<[string, string]> = [['travel', 'Travel'], ['stay', 'A place to stay'], ['tickets', 'Tickets and events'], ['dining', 'Restaurants'], ['shopping', 'Shopping'], ['other', 'Something else']];
export const STABLE = ['USDT', 'USDC', 'DAI', 'PYUSD'];
const date = (d: string) => day(`${d}T12:00:00Z`);
export const askDetails = (r: Pick<Req, 'category' | 'date_from' | 'date_to' | 'budget'>): string => [CATS.find(([k]) => k === r.category)?.[1], r.date_from && (r.date_to && r.date_to !== r.date_from ? `${date(r.date_from)} to ${date(r.date_to)}` : date(r.date_from)), r.budget && `budget ${usd(Number(r.budget) * 100)}`].filter(Boolean).join(' · ');
