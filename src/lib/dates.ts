// One way to write a date on the server and in the browser (release 46 port): only Intl's numbers in UTC (PiggyBank
// serves cardholders worldwide and writes times in UTC), the words are ours. Intl's own words and spaces differ between
// Node and browsers, so a page rendered twice showed two texts. No imports: unit tested in Node.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
type Parts = { y: number; m: number; d: number; h: string; min: string };
function parts(iso: string | number | Date): Parts | null {
  const t = typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  if (Number.isNaN(t.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return { y: t.getUTCFullYear(), m: t.getUTCMonth() + 1, d: t.getUTCDate(), h: pad(t.getUTCHours()), min: pad(t.getUTCMinutes()) };
}
type In = string | number | Date | null | undefined;
/** "14 Nov, 15:05 UTC" */
export const whenUtc = (iso: In): string => { const p = iso == null || iso === '' ? null : parts(iso); return p ? `${p.d} ${SHORT[p.m - 1]}, ${p.h}:${p.min} UTC` : ''; };
/** "14 November 2026" */
export const longDate = (iso: In): string => { const p = iso == null || iso === '' ? null : parts(iso); return p ? `${p.d} ${MONTHS[p.m - 1]} ${p.y}` : ''; };
/** "14/11/2026", for a file or a narrow table */
export const numDate = (iso: In): string => { const p = iso == null || iso === '' ? null : parts(iso); return p ? `${String(p.d).padStart(2, '0')}/${String(p.m).padStart(2, '0')}/${p.y}` : ''; };
