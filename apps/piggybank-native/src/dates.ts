// Calendar sums for the date picker (pure; days are text like 2026-12-24, so no time zone can move them).
const NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const two = (n: number) => String(n).padStart(2, '0');
/** The weeks of a month, Monday first; null where a week reaches into another month. */
export function monthGrid(month: string): Array<Array<string | null>> {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const first = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7, days = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = [...Array<null>(first).fill(null), ...Array.from({ length: days }, (_, i) => `${month}-${two(i + 1)}`)];
  while (cells.length % 7) cells.push(null);
  return Array.from({ length: cells.length / 7 }, (_, i) => cells.slice(i * 7, i * 7 + 7));
}
export function addMonths(month: string, n: number): string { const [y, m] = month.split('-').map(Number) as [number, number]; const d = new Date(Date.UTC(y, m - 1 + n, 1)); return `${d.getUTCFullYear()}-${two(d.getUTCMonth() + 1)}`; }
export const monthName = (month: string): string => `${NAMES[Number(month.slice(5, 7)) - 1] ?? ''} ${month.slice(0, 4)}`;
export const niceDate = (d: string): string => `${NAMES[Number(d.slice(5, 7)) - 1] ?? ''} ${Number(d.slice(8, 10))}, ${d.slice(0, 4)}`;
/** "2026-12-24T09:30" to its day and its time; anything else is empty. */
export function splitStamp(v: string): { day: string; clock: string } { const m = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{2}:\d{2}))?/.exec(v); return { day: m?.[1] ?? '', clock: m?.[2] ?? '' }; }

// One way to write a date, as the website's src/lib/dates.ts: the phone gives only the numbers, in Toronto time, and the words are
// ours. A phone's own words differ from a computer's ("Dec 31 at 00:00", not "Dec 31, 00:00"), so a rule that read them failed on an iPhone only.
const T = 'America/Toronto';
function parts(iso: unknown): { y: number; m: number; d: number; time: string } | null {
  if (typeof iso !== 'string' || !iso) return null;
  const t = new Date(/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00Z` : iso);
  if (Number.isNaN(t.getTime())) return null;
  const [y, m, d] = t.toLocaleDateString('en-CA', { timeZone: T, year: 'numeric', month: '2-digit', day: '2-digit' }).match(/\d+/g)!.map(Number);
  const [h, min] = t.toLocaleTimeString('en-GB', { timeZone: T, hour: '2-digit', minute: '2-digit', hour12: false }).match(/\d+/g)!;
  return { y: y!, m: m!, d: d!, time: `${h === '24' ? '00' : h!.padStart(2, '0')}:${min}` };
}
/** "14:05" */
export const clock = (iso: unknown): string => parts(iso)?.time ?? '';
/** "Nov 14" */
export const shortDay = (iso: unknown): string => { const p = parts(iso); return p ? `${NAMES[p.m - 1]!.slice(0, 3)} ${p.d}` : ''; };
/** "Nov 14, 10:05"; a day with no time stays that day. */
export const when = (iso: unknown): string => { const p = parts(iso); return p && /^.{10}$/.test(String(iso)) ? shortDay(iso) : p ? `${shortDay(iso)}, ${p.time}` : ''; };
/** "Nov 14, 2026" */
export const day = (iso: unknown): string => { const p = parts(iso); return p ? `${shortDay(iso)}, ${p.y}` : ''; };
/** "November 14, 2026" */
export const longDay = (iso: unknown): string => { const p = parts(iso); return p ? `${NAMES[p.m - 1]} ${p.d}, ${p.y}` : ''; };
/** When a task is due. Midnight is the end of the day before, and that day is what was chosen: "Dec 24", not "Dec 25, 00:00". */
export const dueWhen = (iso: string): string => (parts(iso)?.time === '00:00' ? shortDay(new Date(Date.parse(iso) - 3_600_000).toISOString()) : when(iso));
