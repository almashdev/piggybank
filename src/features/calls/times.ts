// The words for the time of a call, in the guest's own time zone. Pure: the page and the emails share it, and
// apps/piggybank-native/src/call-times.ts is the same text (the test compares them). The numbers come from Intl, the words are ours.
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const OUR_ZONE = 'America/Toronto';
/** The zone when the device knows it, else ours. */
export function zoneOr(tz: string | null | undefined): string { try { if (tz) { new Intl.DateTimeFormat('en-US', { timeZone: tz }); return tz; } } catch { /* unknown */ } return OUR_ZONE; }
export const ownZone = (): string => zoneOr(Intl.DateTimeFormat().resolvedOptions().timeZone);
/** "Europe/Paris" as "Paris time" */
export const zoneWord = (tz: string): string => (/^(UTC|GMT|Etc\/)/.test(tz) ? `${tz.replace(/^Etc\//, '')} time` : `${(tz.split('/').pop() ?? tz).replace(/_/g, ' ')} time`);
/** "Monday, January 5" */
export function callDay(iso: string, tz: string): string {
  const [m, d, y] = new Date(iso).toLocaleDateString('en-US', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).match(/\d+/g)!.map(Number) as [number, number, number];
  return `${DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()]}, ${MONTHS[m - 1]} ${d}`;
}
/** "14:30" */
export function callTime(iso: string, tz: string): string {
  const [h, min] = new Date(iso).toLocaleTimeString('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hour12: false }).match(/\d+/g)!;
  return `${h === '24' ? '00' : h!.padStart(2, '0')}:${min}`;
}
/** "Monday, January 5 at 16:00, Paris time (10:00 in Toronto)" */
export function callWhen(iso: string, zone: string): string {
  const tz = zoneOr(zone), day = callDay(iso, tz), time = callTime(iso, tz), said = `${day} at ${time}, ${zoneWord(tz)}`, there = callDay(iso, OUR_ZONE), clock = callTime(iso, OUR_ZONE);
  return day === there && time === clock ? said : `${said} (${day === there ? '' : `${there}, `}${clock} in Toronto)`;
}
/** The available times under their days, as that zone counts days. */
export function slotDays(slots: readonly string[], tz: string): Array<{ day: string; slots: Array<[string, string]> }> {
  const out: Array<{ day: string; slots: Array<[string, string]> }> = [];
  for (const s of slots) {
    const day = callDay(s, tz), last = out[out.length - 1], one: [string, string] = [s, callTime(s, tz)];
    if (last?.day === day) last.slots.push(one); else out.push({ day, slots: [one] });
  }
  return out;
}
/** What somebody typed as a name, as an email may say it: the first word, letters only, short. Null when it is a link, a number or a sentence in disguise. */
export function guestName(typed: string | null | undefined): string | null {
  const all = (typed ?? '').normalize('NFKC').trim(), first = all.split(/\s+/)[0] ?? '';
  return all.length <= 60 && !/[:/@<>\d]|\.\p{L}{2,}/u.test(all) && /^\p{L}[\p{L}\p{M}'’-]{0,23}$/u.test(first) ? first : null;
}
