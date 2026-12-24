import { ontarioHolidays, OBSERVANCES } from '@almash/kit/src/place-data/holidays.ts';

// The holiday calendar of the campaigns: public holidays from the shared rules, plus the retail days worked out from their own
// rule. A draft is written 21 days ahead; a person finishes it and an Admin approves it. Days of remembrance never get a promotion.
export interface HolidayPlan { key: string; name: string; on: string; subject: string; heading: string; body: string }
const utc = (y: number, m: number, d: number) => new Date(Date.UTC(y, m, d));
const nth = (y: number, m: number, wd: number, n: number) => utc(y, m, 1 + ((wd - utc(y, m, 1).getUTCDay() + 7) % 7) + (n - 1) * 7);
const iso = (d: Date) => d.toISOString().slice(0, 10);
const QUIET = new Set(['Good Friday']);
const retail = (y: number): Array<[string, Date]> => [["Valentine's Day", utc(y, 1, 14)], ["Mother's Day", nth(y, 4, 0, 2)], ["Father's Day", nth(y, 5, 0, 3)], ['Halloween', utc(y, 9, 31)], ['Black Friday', new Date(nth(y, 10, 4, 4).getTime() + 86_400_000)]];

export function plan(name: string, on: string): HolidayPlan {
  return { key: `${name.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-')}-${on.slice(0, 4)}`, name, on, subject: `${name} with PiggyBank`, heading: `${name} is here`,
    body: 'Plans for the day? Open the Telegram bot to see your balance, top up with crypto or ask a question.\n\nA person on our team reads every message and answers in the chat.' };
}
/** Every campaign day from `from`, for `days` days, in order. */
export function holidaysBetween(from: string, days: number): HolidayPlan[] {
  const y = Number(from.slice(0, 4)), end = iso(new Date(Date.parse(`${from}T00:00:00Z`) + days * 86_400_000));
  return [y, y + 1].flatMap((yr) => [...ontarioHolidays(yr).filter((h) => !QUIET.has(h.name)).map((h) => [h.name, h.date] as [string, Date]), ...retail(yr)])
    .map(([n, d]) => plan(n, iso(d))).filter((h) => h.on >= from && h.on <= end).sort((a, b) => a.on.localeCompare(b.on));
}
/** Heritage months and days of remembrance: shown beside the calendar so a post is planned with care, never as a sale. */
export const CARE_DAYS = OBSERVANCES;
export const torontoToday = (now = new Date()): string => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
