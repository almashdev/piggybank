import { deskScreen, type Channel } from './desk.ts';
// Pure helpers for the team screens: dates, words and the values a form sends to the door.
const T = 'America/Toronto';
/** The site's date style (Toronto time, 24 hour clock). */
export const when = (iso: unknown): string => {
  if (typeof iso !== 'string' || !iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('en-CA', { timeZone: T, month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });
};
export const day = (iso: string | null | undefined): string => (iso ? new Date(iso).toLocaleDateString('en-CA', { timeZone: T, month: 'short', day: 'numeric', year: 'numeric' }) : '');
export const label = (s: string | null | undefined): string => (s ? s.replace(/_/g, ' ').replace(/^./, (x) => x.toUpperCase()) : '');
/** A date with no time ("2026-12-23") as the site writes it. */
export const dueDay = (d: string): string => day(`${d.slice(0, 10)}T12:00:00Z`);
/** The start of a message for a list: the server sends at most `max` letters, so a full one was cut and ends at a whole word. */
export const cutLine = (s: string | null | undefined, max: number): string | undefined => (!s ? undefined : s.length < max ? s : `${s.replace(/\s+\S*$/, '')}...`);
export const usd = (cents: number | string | null | undefined): string => {
  const c = Number(cents ?? 0);
  return `${c < 0 ? '-' : ''}$${(Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
};
/** "2 h 5 min" for a wait in minutes. */
export const pts = (n: number | string | null | undefined): string => Number(n ?? 0).toLocaleString('en-US');
export const wait = (min: number): string => (min >= 60 ? `${Math.floor(min / 60)} h ${min % 60} min` : `${min} min`);
/** Time left or overdue, for a reply deadline. */
export const left = (m: number): string => (m < 0 ? `overdue by ${wait(Math.abs(m))}` : m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min left` : `${m} min left`);
export const hour = (h: number): string => `${String(h).padStart(2, '0')}:00`;
export const UUID = /^[0-9a-f-]{36}$/;
/** The name shown for a lead: the site's who(). */
export const leadName = (l: { name: string | null; email: string | null; telegram_username: string | null }): string => l.name || l.email || (l.telegram_username ? `@${l.telegram_username}` : 'Telegram lead');
/** The text of a star rating. */
export const stars = (n: number): string => '★'.repeat(Math.max(0, Math.min(5, n))) + '☆'.repeat(Math.max(0, 5 - n));
/** Where an agent stands: the first thing that is missing, in the order an Admin fixes it (the site's words). */
export const agentState = (r: { enabled: boolean; has_key: boolean; academy: { sections: number; passed: number; trained: boolean } }): string =>
  !r.has_key ? 'Off: its key is not made yet' : !r.academy.trained ? (r.enabled ? 'Paused: it must pass its academy again' : `Off: ${r.academy.passed} of ${r.academy.sections} academy sections passed`) : r.enabled ? 'On' : 'Off: ready to switch on';
/** A saved reply put under what was typed, with the first name and the case number filled in (the site's reply box does the same). */
export const fillReply = (typed: string, body: string, v: { name?: string; case?: string }): string => `${typed ? `${typed}\n\n` : ''}${body.replace(/\{name\}/g, () => v.name || '{name}').replace(/\{case\}/g, () => v.case || '{case}')}`;
export const hasGap = (s: string): boolean => /\{(name|case)\}/.test(s);
/** The first name for a greeting; "there" when only an address or a made-up name is known. */
export const firstName = (n: string | null | undefined): string => { const w = (n ?? '').trim(); return !w || w.includes('@') || /^(Telegram|Website) /.test(w) ? 'there' : w.split(/\s+/)[0]!; };
/** A moment as a date field holds it, in Toronto time: 2026-12-24T09:30. */
export function torontoStamp(at: string | number | Date): string {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-CA', { timeZone: T, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hour12: false }).formatToParts(new Date(at)).map((x) => [x.type, x.value]));
  return `${p.year}-${p.month}-${p.day}T${p.hour === '24' ? '00' : p.hour}:${p.minute}`;
}
export type Fld = { name: string; kind?: 'text' | 'long' | 'number' | 'date' | 'select' | 'bool' | 'datetime' | 'url' | 'decimal'; required?: boolean; min?: number; max?: number };
/**
 * Turn what a person typed into door arguments, the way the site's act() does (numbers as numbers, booleans as
 * booleans) and with the site's own checks, so a bad value is refused before the call. Returns the problem in words.
 */
export function formValues(fields: Fld[], v: Record<string, string>): { ok: true; p: Record<string, unknown> } | { ok: false; error: string } {
  const p: Record<string, unknown> = {};
  for (const f of fields) {
    const raw = (v[f.name] ?? '').trim();
    if (f.kind === 'bool') { p[f.name] = raw === 'true'; continue; }
    if (!raw) { if (f.required) return { ok: false, error: 'Fill in every field that is needed.' }; if (f.kind === 'select') p[f.name] = ''; else if (f.kind !== 'number') p[f.name] = ''; continue; }
    if (f.min !== undefined && raw.length < f.min) return { ok: false, error: `That is too short (at least ${f.min} characters).` };
    if (f.max !== undefined && raw.length > f.max) return { ok: false, error: `That is too long (at most ${f.max} characters).` };
    if (f.kind === 'number') { const n = Number(raw); if (Number.isNaN(n)) return { ok: false, error: 'Enter a number.' }; p[f.name] = n; }
    else p[f.name] = raw;
  }
  return { ok: true, p };
}

/** The screen for a site address the team's data links to (/staff/leads/<id>, /staff/cases?id=...). Null when the app has no such screen. */
export function routeFor(url: string | null | undefined): { name: string; params: Record<string, string> } | null {
  if (!url) return null;
  const m = /^(?:https?:\/\/[^/]+)?(\/[^?#]*)(?:\?([^#]*))?/.exec(url);
  if (!m) return null;
  const seg = m[1]!.split('/').filter(Boolean);
  const q = Object.fromEntries(new URLSearchParams(m[2] ?? '')) as Record<string, string>;
  if (seg[0] !== 'staff' || seg.length < 2) return null;
  const pages: Record<string, string> = { todos: 'StaffTodos', agents: 'StaffAgents', unanswered: 'StaffInbox', inbox: 'StaffInbox', chat: 'StaffChat', leads: 'StaffLeads', cardholders: 'StaffCardholders', 'data-checks': 'StaffDataChecks', cases: 'StaffCases', disputes: 'StaffDisputes',
    shipments: 'StaffShipments', reviews: 'StaffReviews', visitors: 'StaffVisitors', 'live-now': 'StaffLiveNow', notifications: 'StaffNotifications', alerts: 'StaffAlerts', bug: 'StaffBug', 'bug-reports': 'StaffBugReports',
    academy: 'StaffAcademy', guide: 'StaffGuide', agreement: 'StaffAgreement', activity: 'StaffActivity', search: 'StaffSearch', social: 'StaffSocial', growth: 'StaffGrowth', townhall: 'StaffTownhall', passkeys: 'StaffPasskeys' };
  const name = pages[seg[1]!];
  if (!name) return null;
  // the one inbox of the site names the open conversation in the address: telegram:<chat>, chat:<id>, support:<cardholder>, case:<id> or social:<message>
  const open = seg[1] === 'inbox' && !seg[2] ? /^(telegram|chat|support|case|social):([0-9a-f-]{1,40})$/.exec(q.open ?? '') : null;
  if (open) return deskScreen(open[1] as Channel, open[2]!);
  if (seg[1] === 'bug-reports' && /^[0-9a-f-]{36}$/.test(q.id ?? '')) return { name: 'StaffBugReport', params: { id: q.id! } };
  const id = seg[2];
  if (id) {
    if (seg[1] === 'leads') return { name: 'StaffLeadsItem', params: { id } };
    if (seg[1] === 'chat') return { name: 'StaffChatItem', params: { id } };
    if (seg[1] === 'cardholders') return { name: 'StaffCardholdersItem', params: q.tab ? { id, tab: q.tab } : { id } };
    if (seg[1] === 'inbox') return { name: 'StaffInboxItem', params: { chat: id } };
    if (seg[1] === 'academy') return { name: 'StaffAcademyItem', params: { slug: id } };
    return null;
  }
  return { name, params: q };
}
