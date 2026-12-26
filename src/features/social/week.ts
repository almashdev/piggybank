// The weeks of the social queue, counted in Toronto days like every time in the portals. No imports: unit tested.
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
/** The Toronto day an instant falls on. */
export const torontoDay = (iso: string): string => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Toronto' });
/** The Monday of the week an instant falls in. */
export const weekOf = (iso: string): string => { const d = torontoDay(iso); return addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7)); };
export const dayOf = (day: string, name = false): string => { const d = new Date(`${day}T00:00:00Z`); return `${name ? `${DAYS[d.getUTCDay()]!.slice(0, 3)} ` : ''}${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`; };
