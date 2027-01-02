// Pure helpers for the Admin screens: how a form becomes the arguments of a door write (the same rules as the website's
// action: n is a number, b a boolean, j JSON), what is still missing, and how dates and money are written. No React import.
import { isoDay } from './dates.ts';
export { when } from './dates.ts';
export type FieldKind = 'text' | 'long' | 'digits' | 'date' | 'datetime' | 'email' | 'url' | 'select' | 'check';
export interface FieldDef {
  key: string; label: string; kind?: FieldKind; options?: Array<[string, string]>; required?: boolean; init?: string; hint?: string;
  /** How the value is sent: s text (default), n number, b true or false, j JSON */
  as?: 's' | 'n' | 'b' | 'j';
  /** a number's limits; on a text, `max` is the most letters it takes */
  min?: number; max?: number;
}
export type Values = Record<string, string>;
export type Built = { ok: true; p: Record<string, unknown> } | { ok: false; error: string };

export const initial = (fields: FieldDef[]): Values => Object.fromEntries(fields.map((f) => [f.key, f.init ?? (f.kind === 'check' ? 'false' : '')]));

/** The labels of required fields that are still empty. */
export const missing = (fields: FieldDef[], v: Values): string[] => fields.filter((f) => f.required && f.kind !== 'check' && !(v[f.key] ?? '').trim()).map((f) => f.label);

export function buildParams(fields: FieldDef[], v: Values, set: Record<string, unknown> = {}): Built {
  const gone = missing(fields, v);
  if (gone.length) return { ok: false, error: `Fill in: ${gone.join(', ')}.` };
  const p: Record<string, unknown> = { ...set };
  for (const f of fields) {
    const raw = v[f.key] ?? '';
    if (f.as === 'n') {
      if (raw.trim() === '' || Number.isNaN(Number(raw))) return { ok: false, error: `${f.label}: enter a number.` };
      const n = Number(raw);
      if ((f.min !== undefined && n < f.min) || (f.max !== undefined && n > f.max)) return { ok: false, error: `${f.label}: use a number from ${f.min ?? 'any'} to ${f.max ?? 'any'}.` };
      p[f.key] = n;
    } else if (f.as === 'b') p[f.key] = raw === 'true' || raw === 'on';
    else if (f.as === 'j') { try { p[f.key] = JSON.parse(raw); } catch { return { ok: false, error: `${f.label}: that value is not in the allowed form.` }; } }
    else if (f.max !== undefined && raw.trim().length > f.max) return { ok: false, error: `${f.label}: at most ${f.max} characters.` };
    else p[f.key] = raw.trim();
  }
  return { ok: true, p };
}

/** One setting as the database gives it; the website shows it with the same words (src/features/portal/setting-field.ts). */
export interface Setting { key: string; value: unknown; label: string; grp: string; kind: string; min?: number | string | null; max?: number | string | null; choices?: unknown; hint?: string | null; money?: boolean | null; /** the value that waits for a second Admin */ waiting?: string | null }
export const groupName = (g: string): string => (g === 'seo' ? 'SEO' : label(g));
export function settingField(r: Setting): FieldDef {
  const has = (v: unknown) => v !== null && v !== undefined && v !== '', shown = has(r.value) ? String(r.value) : '';
  const limits = [has(r.min) && has(r.max) ? `From ${r.min} to ${r.max}` : has(r.min) ? `At least ${r.min}` : has(r.max) ? `At most ${r.max}` : '', (r.hint ?? '').replace(/\.$/, ''), r.money ? 'A second Admin approves a change' : ''].filter(Boolean).join('. ');
  const base = { key: 'value', label: r.label, ...(limits ? { hint: `${limits}.` } : {}) };
  if (r.kind === 'switch') return { ...base, kind: 'select', as: 'j', options: [['true', 'On'], ['false', 'Off']], init: String(r.value === true) };
  if (r.kind === 'list') return { ...base, kind: 'long', as: 'j', init: JSON.stringify(r.value ?? []) };
  const options = (Array.isArray(r.choices) ? r.choices : []).map((c): [string, string] => {
    const o = (c && typeof c === 'object' && !Array.isArray(c) ? c : null) as { value?: unknown; label?: unknown } | null, v = Array.isArray(c) ? c[0] : o ? o.value ?? '' : c, l = Array.isArray(c) ? c[1] ?? c[0] : o ? o.label ?? v : c;
    return [String(v), label(String(l)) || 'Not set'];
  });
  if (options.length) return { ...base, kind: 'select', options: options.some(([v]) => v === shown) ? options : [[shown, shown || 'Choose'], ...options], init: shown, ...(r.kind === 'number' ? { as: 'n' as const } : {}) };
  if (r.kind === 'number') return { ...base, kind: 'digits', as: 'n', required: true, init: shown };
  return { ...base, kind: r.kind === 'longtext' ? 'long' : r.kind === 'url' ? 'url' : 'text', init: shown };
}

/** An amount in cents of any currency, as the site's books write it: "1,234.56 CAD". */
export const money = (cents: number, cur: string): string => `${cents < 0 ? '-' : ''}${(Math.abs(cents) / 100).toLocaleString('en-CA', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ${cur}`;
/** Today in Toronto, the day the books go by: "2026-12-26". */
export const today = (now = new Date()): string => isoDay(now);
export const usd = (cents: number | string | null | undefined): string => {
  const c = Number(cents ?? 0);
  return `${c < 0 ? '-' : ''}$${(Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
/** What a request for a second Admin is about; the site has the same words in src/features/card/format.ts. */
export const APPROVAL: Record<string, string> = { adjust: 'Balance correction', deposit_release: 'Held deposit', tier_rules: 'Tier rules', broadcast: 'Broadcast', case_return: 'Balance return', setting: 'Setting', concierge_refund: 'Concierge refund', prize: 'Leaderboard prize', payout_run: 'Partner payouts', payment_fix: 'Corrected payment', payment_take: 'Recorded payment', account_merge: 'Joined accounts' };
/** The issuer's decline codes in plain words, the same as on the site (src/features/card/format.ts). */
const DECLINES: Record<string, string> = { mcc_blocked_user: 'Kind of shop blocked by the person', mcc_blocked_program: 'Kind of shop the card does not support', merchant_blocked: 'Shop blocked by the person', channel_disabled: 'Way of paying switched off by the person', '3ds_failed': 'Online check not approved' };
export const declineWord = (code: string): string => DECLINES[code] ?? label(code);
/** The part of a page an address asks for (?view=), when the page has it. */
export const partOf = (parts: Array<[string, string]>, asked: string | undefined, first: string): string => (parts.some(([k]) => k === asked) ? asked! : first);
/** What a write answers, as the website says it: the database's own words, a wait for a second Admin, or the words of the button. */
export function saidBy(data: unknown, done: string): string {
  const o = (data && typeof data === 'object' ? data : {}) as { waiting?: unknown; say?: unknown; notice?: unknown };
  return o.waiting === true && typeof o.say !== 'string' ? 'Waiting for a second Admin. Nothing changes until they approve it.' : typeof o.say === 'string' ? o.say : typeof o.notice === 'string' ? o.notice : done;
}
/** One line of a report: a number and its name are one title ("1010 Bank account"), the amounts stand under it with their headings. */
export function ledgerLine(head: string[], r: string[]): { title: string; detail?: string } {
  const n = /^(Name|What)$/.test(head[1] ?? '') ? 2 : 1;
  return { title: r.slice(0, n).filter(Boolean).join(' '), detail: r.slice(n).map((c, k) => (c && head[n + k] ? `${head[n + k]}: ${c}` : c)).filter(Boolean).join(', ') || undefined };
}
/** One line of the audit log in words; the site has the same in src/features/card/format.ts. A write through the team's door is named by what it did. */
const DID: Record<string, string> = { row_insert: 'Added', row_update: 'Changed', row_delete: 'Removed' };
export function auditWords(r: { action: string; target_kind: string | null; target_id: string | null }): { did: string; on: string } {
  const words = (s: string | null) => (s ?? '').replace(/_/g, ' ');
  if (r.target_kind === 'door') return { did: label(r.target_id), on: '' };
  return { did: DID[r.action] ?? label(r.action), on: [words(r.target_kind), words(r.target_id)].filter(Boolean).join(' ') };
}
export const label = (s: string | null | undefined): string => (s ? s.replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase()) : '');
/** "12 USDT, 3 BTC" from { USDT: '12', BTC: '3' } */
export const sums = (o: Record<string, string> | null | undefined): string => Object.entries(o ?? {}).map(([t, v]) => `${Number(v)} ${t}`).join(', ') || '0';
/** The link or token an investor pastes: a token of 43 characters from an emailed link, or the token itself. */
export function investorToken(v: string): string | null {
  const m = /\/investor\/in\/([A-Za-z0-9_-]{43})(?:[/?#]|$)/.exec(v.trim());
  const t = m?.[1] ?? v.trim();
  return /^[A-Za-z0-9_-]{43}$/.test(t) ? t : null;
}
/** A partner page link: https://host/partners/<code>/<key> */
export function partnerLink(v: string): { code: string; key: string } | null {
  const m = /\/partners\/([a-z0-9]{4,20})\/([A-Za-z0-9_-]{20,80})(?:[/?#]|$)/.exec(v.trim());
  return m ? { code: m[1]!, key: m[2]! } : null;
}
/** What the parts leave of a payment, in cents; below zero when they are more. Null when something is not a number. */
export function partsLeft(total: string, parts: ReadonlyArray<{ amount: string }>): number | null {
  const cents = (s: string): number => (/^\d+(\.\d{1,2})?$/.test(s.replace(/[,\s]/g, '')) ? Math.round(Number(s.replace(/[,\s]/g, '')) * 100) : NaN);
  if (!total.trim()) return null;
  const left = cents(total) - parts.reduce((s, x) => s + (x.amount.trim() ? cents(x.amount) : 0), 0);
  return Number.isNaN(left) ? null : left;
}
const lastOpen = (parts: ReadonlyArray<{ amount: string }>): boolean => parts.length > 1 && !parts.at(-1)!.amount.trim();
/** What an empty last part takes, for its box: "40.00". Empty when nothing is left, or when it is not the empty last one. */
export const restFor = (n: number, total: string, parts: ReadonlyArray<{ amount: string }>): string => { const left = partsLeft(total, parts); return n === parts.length - 1 && lastOpen(parts) && left !== null && left > 0 ? (left / 100).toFixed(2) : ''; };
/** The line under a split payment. */
export function partsHint(total: string, parts: ReadonlyArray<{ amount: string }>, say: (cents: number) => string): string {
  const left = partsLeft(total, parts);
  if (left === null) return total.trim() ? 'Use numbers such as 100.00.' : 'Enter the amount of the payment first.';
  if (left < 0) return `The parts are ${say(-left)} more than the payment.`;
  if (lastOpen(parts)) return left ? `The last part takes the rest: ${say(left)}.` : 'Nothing is left for the last part. Remove it, or lower another one.';
  return left ? `${say(left)} is not placed yet. Leave the last amount empty and it takes the rest.` : 'The parts add up.';
}
/** When one Admin is not enough. The database has the same rule (app._second_admin). */
export const secondAdminRule = (limit: number): string => `One Admin may do up to $${Number(limit)} alone in 24 hours, everything added up. Above that, or when a currency has no rate in US dollars today, a second Admin approves it first.`;
