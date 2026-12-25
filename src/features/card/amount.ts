// Money and day counts as people type them in a chat: $100, 1,000, 100 usd, 1.5k. Null for anything that is not one amount.
export function typedAmount(raw: string): number | null {
  const t = raw.trim().toLowerCase().replace(/^(?:us)?\$\s*/, '').replace(/\s*(?:us)?\$$/, '').replace(/\s*(?:usd|dollars?|bucks)$/, '').trim();
  const m = /^(\d{1,3}(?:,\d{3})+|\d{1,9})(\.\d{1,2})?(k)?$/.exec(t);
  if (!m) return null;
  const n = Number(m[1]!.replace(/,/g, '') + (m[2] ?? '')) * (m[3] ? 1000 : 1);
  return n > 0 ? Math.round(n * 100) / 100 : null;
}
export const typedDays = (raw: string): number | null => { const m = /^(\d{1,3})\s*(?:d|days?)?$/i.exec(raw.trim()); return m && Number(m[1]) > 0 ? Number(m[1]) : null; };
/** 2026-11, 11/2026, nov 2026, november. A month without a year is the latest one that has begun. */
export function typedMonth(raw: string, now = new Date()): string | null {
  const t = raw.trim().toLowerCase(), names = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
  const [y, m] = now.toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }).split('-').map(Number) as [number, number];
  const iso = /^(20\d{2})-(\d{1,2})$/.exec(t), slash = /^(\d{1,2})\/(20\d{2})$/.exec(t), word = /^([a-z]{3,9})\.?(?:\s+(20\d{2}))?$/.exec(t);
  const month = iso ? Number(iso[2]) : slash ? Number(slash[1]) : word ? names.indexOf(word[1]!.slice(0, 3)) + 1 : 0;
  if (month < 1 || month > 12) return null;
  const year = iso ? Number(iso[1]) : slash ? Number(slash[2]) : word?.[2] ? Number(word[2]) : month > m ? y - 1 : y;
  return year > y || (year === y && month > m) ? null : `${year}-${String(month).padStart(2, '0')}`;
}
/** The latest months, newest first, in Toronto time. */
export function lastMonths(n: number, now = new Date()): string[] {
  const [y, m] = now.toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }).split('-').map(Number) as [number, number];
  return Array.from({ length: n }, (_, i) => { const k = y * 12 + m - 1 - i; return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, '0')}`; });
}
export const monthName = (ym: string): string => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'short', year: 'numeric', timeZone: 'UTC' });
