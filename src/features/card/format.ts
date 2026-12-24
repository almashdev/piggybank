// Money is always shown the same way: $1,234.56 with the currency sign, tabular numerals, and points with their value.
export const usd = (cents: number | string | null | undefined): string => {
  const c = Number(cents ?? 0);
  return `${c < 0 ? '-' : ''}$${(Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
export const pts = (n: number | string | null | undefined): string => Number(n ?? 0).toLocaleString('en-US');
export const pct = (bps: number): string => `${(bps / 100).toLocaleString('en-US', { maximumFractionDigits: 2 })}%`;
const T = 'America/Toronto';
export const day = (iso: string | null | undefined): string => (iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: T, month: 'short', day: 'numeric', year: 'numeric' }) : '');
export const at = (iso: string | null | undefined): string => (iso ? new Date(iso).toLocaleString('en-CA', { timeZone: T, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }) : '');
export const label = (s: string | null | undefined): string => (s ? s.replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase()) : '');
/** CSV cell: quoted, and a leading = + - @ is neutralised so a spreadsheet never runs it as a formula; a plain number keeps its minus. */
export const csvCell = (v: unknown): string => { const s = String(v ?? ''); const safe = /^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s) ? `'${s}` : s; return `"${safe.replace(/"/g, '""')}"`; };
/** Did it happen within the last so many hours? */
export const recent = (iso: string | null | undefined, hours: number): boolean => !!iso && Date.now() - Date.parse(iso) < hours * 3600_000;
/** Is this time still ahead? (for undo windows and deadlines shown on a page) */
export const future = (iso: string | null | undefined): boolean => !!iso && Date.parse(iso) > Date.now();
