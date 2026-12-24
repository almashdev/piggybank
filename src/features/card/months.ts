// Months as YYYY-MM in Toronto time, newest first, for the month pickers.
const now = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto' }).slice(0, 7);
export function monthsSince(since: string, until = now(), most = 60): string[] {
  const out: string[] = [];
  let [y, m] = until.split('-').map(Number) as [number, number];
  while (out.length < most) {
    const v = `${y}-${String(m).padStart(2, '0')}`;
    if (v < since && out.length) break;
    out.push(v);
    if (v <= since) break;
    m -= 1; if (m === 0) { m = 12; y -= 1; }
  }
  return out;
}
export const monthName = (m: string, short = false): string => new Date(`${m}-15T12:00:00Z`).toLocaleDateString('en-US', short ? { month: 'short', timeZone: 'UTC' } : { month: 'long', year: 'numeric', timeZone: 'UTC' });
