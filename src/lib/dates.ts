// One way to write a date on the server and in the browser (release 46 port): Intl's numbers in Toronto time, as in the
// phone app and the bot, and the words are ours. Intl's own words and spaces differ between
// Node and browsers, so a page rendered twice showed two texts. No imports: unit tested in Node.
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
type Parts = { y: number; m: number; d: number; h: string; min: string };
const TORONTO = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' });
function parts(iso: string | number | Date): Parts | null {
  const t = typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? new Date(`${iso}T12:00:00Z`) : new Date(iso);
  if (Number.isNaN(t.getTime())) return null;
  const at = Object.fromEntries(TORONTO.formatToParts(t).map((p) => [p.type, p.value]));
  return { y: Number(at.year), m: Number(at.month), d: Number(at.day), h: at.hour!.padStart(2, '0'), min: at.minute!.padStart(2, '0') };
}
type In = string | number | Date | null | undefined;
/** "Nov 14, 10:05", Toronto time */
export const whenToronto = (iso: In): string => { const p = iso == null || iso === '' ? null : parts(iso); return p ? `${SHORT[p.m - 1]} ${p.d}, ${p.h}:${p.min}` : ''; };
/** When a task is due. Midnight is the end of the day before, and that day is what was chosen: "Dec 24", not "Dec 25, 00:00". */
export const dueToronto = (iso: In): string => { const w = whenToronto(iso); return w.endsWith(', 00:00') ? whenToronto(new Date(iso!).getTime() - 3_600_000).split(',')[0]! : w; };
/** "November 14, 2026" */
export const longDate = (iso: In): string => { const p = iso == null || iso === '' ? null : parts(iso); return p ? `${MONTHS[p.m - 1]} ${p.d}, ${p.y}` : ''; };
/** "14/11/2026", for a file or a narrow table */
export const numDate = (iso: In): string => { const p = iso == null || iso === '' ? null : parts(iso); return p ? `${String(p.d).padStart(2, '0')}/${String(p.m).padStart(2, '0')}/${p.y}` : ''; };
