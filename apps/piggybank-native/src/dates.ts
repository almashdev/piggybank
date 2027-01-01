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
// ours. A phone's own words differ from a computer's ("Dec 31 at 00:00", not "Dec 31, 00:00"), so a rule that read them failed on an
// iPhone only. Month, day, year is the one order every phone agrees on: Android 14 turned Canada's year, month, day around.
const T = 'America/Toronto';
type Parts = { y: number; m: number; d: number; time: string };
function parts(iso: unknown): Parts | null {
  if (iso === null || iso === undefined || iso === '') return null;
  const t = new Date(typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso}T12:00:00Z` : (iso as string | number | Date));
  if (Number.isNaN(t.getTime())) return null;
  const [m, d, y] = t.toLocaleDateString('en-US', { timeZone: T, year: 'numeric', month: '2-digit', day: '2-digit' }).match(/\d+/g)!.map(Number);
  const [h, min] = t.toLocaleTimeString('en-GB', { timeZone: T, hour: '2-digit', minute: '2-digit', hour12: false }).match(/\d+/g)!;
  return { y: y!, m: m!, d: d!, time: `${h === '24' ? '00' : h!.padStart(2, '0')}:${min}` };
}
const words = (write: (p: Parts) => string) => (iso: unknown): string => { const p = parts(iso); return p ? write(p) : ''; };
const short = (p: Parts) => `${NAMES[p.m - 1]!.slice(0, 3)} ${p.d}`;
/** "14:05" */
export const clock = words((p) => p.time);
/** "Nov 14" */
export const shortDay = words(short);
const moment = words((p) => `${short(p)}, ${p.time}`);
/** "Nov 14, 10:05"; a day with no time stays that day. */
export const when = (iso: unknown): string => (/^\d{4}-\d{2}-\d{2}$/.test(String(iso)) ? shortDay(iso) : moment(iso));
/** "Nov 14, 2026" */
export const day = words((p) => `${short(p)}, ${p.y}`);
/** "November 14, 2026" */
export const longDay = words((p) => `${NAMES[p.m - 1]} ${p.d}, ${p.y}`);
/** "2026-11-14", the day in Toronto: for sums and for what is sent */
export const isoDay = words((p) => `${p.y}-${two(p.m)}-${two(p.d)}`);
/** When a task is due. Midnight is the end of the day before, and that day is what was chosen: "Dec 24", not "Dec 25, 00:00". */
export const dueWhen = (iso: string): string => (clock(iso) === '00:00' ? shortDay(Date.parse(iso) - 3_600_000) : when(iso));
