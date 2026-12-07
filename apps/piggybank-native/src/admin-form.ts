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

const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** "14 Nov, 15:05 UTC", the same words as the website's tables. */
export function when(iso: unknown): string {
  if (typeof iso !== 'string' || !iso) return '';
  const t = /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  if (Number.isNaN(t.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${t.getUTCDate()} ${SHORT[t.getUTCMonth()]}, ${pad(t.getUTCHours())}:${pad(t.getUTCMinutes())} UTC`;
}
export const usd = (cents: number | string | null | undefined): string => {
  const c = Number(cents ?? 0);
  return `${c < 0 ? '-' : ''}$${(Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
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
