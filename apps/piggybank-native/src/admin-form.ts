// Pure helpers for the Admin screens: how a form becomes the arguments of a door write (the same rules as the website's
// action: n is a number, b a boolean, j JSON), what is still missing, and how dates and money are written. No React import.
export type FieldKind = 'text' | 'long' | 'digits' | 'date' | 'datetime' | 'email' | 'url' | 'select' | 'check';
export interface FieldDef {
  key: string; label: string; kind?: FieldKind; options?: Array<[string, string]>; required?: boolean; init?: string; hint?: string;
  /** How the value is sent: s text (default), n number, b true or false, j JSON */
  as?: 's' | 'n' | 'b' | 'j';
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
    else p[f.key] = raw.trim();
  }
  return { ok: true, p };
}

const T = 'America/Toronto';
/** The team's one clock: Toronto time, 24 hours, the same words as the Team pages ("Dec 24, 09:05"). A day alone stays that day. */
export function when(iso: unknown): string {
  if (typeof iso !== 'string' || !iso) return '';
  const dayOnly = /^\d{4}-\d{2}-\d{2}$/.test(iso), t = dayOnly ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  if (Number.isNaN(t.getTime())) return '';
  return t.toLocaleString('en-CA', dayOnly ? { timeZone: 'UTC', month: 'short', day: 'numeric' } : { timeZone: T, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
}
export const usd = (cents: number | string | null | undefined): string => {
  const c = Number(cents ?? 0);
  return `${c < 0 ? '-' : ''}$${(Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
/** What a request for a second Admin is about; the site has the same words in src/features/card/format.ts. */
export const APPROVAL: Record<string, string> = { adjust: 'Balance correction', deposit_release: 'Held deposit', tier_rules: 'Tier rules', broadcast: 'Broadcast', case_return: 'Balance return', setting: 'Setting', concierge_refund: 'Concierge refund', prize: 'Leaderboard prize' };
/** The issuer's decline codes in plain words, the same as on the site (src/features/card/format.ts). */
const DECLINES: Record<string, string> = { mcc_blocked_user: 'Kind of shop blocked by the person', mcc_blocked_program: 'Kind of shop the card does not support', merchant_blocked: 'Shop blocked by the person', channel_disabled: 'Way of paying switched off by the person', '3ds_failed': 'Online check not approved' };
export const declineWord = (code: string): string => DECLINES[code] ?? label(code);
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
