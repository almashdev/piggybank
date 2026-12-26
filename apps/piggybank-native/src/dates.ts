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
