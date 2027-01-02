// The words and the order of the team's working lists: Today, the Inbox, To do and Cardholders. Pure. The rows and who may see them
// come from the database, as on the website; desk.test.ts holds these against the website's own files.
import { dueWhen, isoDay } from './dates.ts';
import { dueDay } from './staff.ts';
export { dueWhen } from './dates.ts';

/** How long someone has waited: "12 min", "3 h", "2 days". */
export const waited = (iso: string | null | undefined, now = Date.now()): string => { if (!iso) return ''; const m = Math.max(0, Math.round((now - Date.parse(iso)) / 60000)); return m < 60 ? `${m} min` : m < 2880 ? `${Math.floor(m / 60)} h` : `${Math.floor(m / 1440)} days`; };
/** The first words of a long line, so the line under it still shows. */
export const clip = (s: string, max = 90): string => (s.length <= max ? s : `${s.slice(0, max).replace(/\s+\S*$/, '')}...`);
/** A page's address in words where the address says nothing. */
export const pageName = (path: string | null | undefined, none = ''): string => (path === '/' ? 'Home page' : path || none);

// ---- Today
export interface Work { kind: string; ref: string; who: string; line: string | null; since: string; due: string | null; late: boolean; hot: boolean; money: boolean; href: string; action: string }
export const KIND: Record<string, string> = { telegram: 'Telegram', email: 'Email', chat: 'Website chat', support: 'Support', case: 'Case', dispute: 'Dispute', social: 'Social', lead: 'Lead', call: 'Call', deposit: 'Top-up', return: 'Send money back', approval: 'Approval', shipment: 'Physical card', todo: 'To-do' };
export const SHOW: Array<[string, string, (w: Work) => boolean]> = [['', 'All', () => true], ['late', 'Late', (w) => w.late], ['money', 'Money', (w) => w.money], ['messages', 'Messages', (w) => w.action === 'Reply'], ['leads', 'Leads', (w) => w.kind === 'lead' || w.kind === 'call']];
export const workWhen = (w: Pick<Work, 'due' | 'late' | 'since'> & { kind?: string }, now = Date.now()): string => (w.due && w.kind === 'call' ? dueWhen(w.due) : w.due ? (w.late ? `due ${dueWhen(w.due)}` : `due ${dueWhen(w.due)}, waiting ${waited(w.since, now)}`) : `waiting ${waited(w.since, now)}`);

// ---- the Inbox: every channel
export const CHANNELS = { telegram: 'Telegram', email: 'Email', chat: 'Website chat', support: 'Support', case: 'Cases', social: 'Social', lead: 'Forms' } as const;
export type Channel = keyof typeof CHANNELS;
export interface Thread { channel: Channel; ref: string; who: string; line: string | null; last_at: string; since: string | null; due: string | null; status: string; owner: string | null; mine: boolean; why?: string | null; /** the platform of a message of Social */ place?: string | null; /** the other channels of the same person, and every conversation of theirs as channel:ref */ also?: Channel[]; refs?: string[] }
/** Why an email was set aside, in plain words. */
export const ASIDE = { automatic: 'Sent by a machine', list: 'A newsletter', spam: 'Spam', pitch: 'Somebody who sells to us', receipt: 'A receipt or a bill', code: 'A sign-in code', bank: 'From a bank', virus: 'It carries a virus', forged: 'The sender is forged', bounce: 'An email of ours that came back', loop: 'From our own address',
  too_many: 'More than 20 emails in one day from this address', many_new: 'Over the daily limit for new addresses', stop: 'They asked to stop our news, and we did' } as const;
export type Aside = keyof typeof ASIDE;
export const asideWords = (why: string | null | undefined): string => (why && Object.hasOwn(ASIDE, why) ? ASIDE[why as Aside] : 'Set aside');
/** A code, a bank notice or a virus has nobody to answer: the database refuses it too. */
export const maybeCustomer = (why: string | null | undefined): boolean => !['code', 'bank', 'virus'].includes(why ?? '');
/** Where a lead comes from, in plain words: the form when it was one, else the source. A test collects every code from the code and the migrations. */
export const LEAD_FORMS: Record<string, string> = { home: 'Email form', contact: 'Contact form', licensing: 'Business form', licensing_call: 'Call booking', chat: 'Website chat', game: 'Prize game', bot: 'Telegram bot', inbox: 'Email', unfinished: 'Form not sent' };
export const LEAD_SOURCES: Record<string, string> = { form: 'Website form', telegram: 'Telegram', email: 'Email', game: 'Prize game', staff: 'Added by the team', unfinished_form: 'Form not sent' };
export const cameFrom = (l: { source: string; form?: string | null }): string => LEAD_FORMS[l.form ?? ''] ?? LEAD_SOURCES[l.source] ?? 'Website form';
/** A conversation's channels in words. Social says its platform. */
export const channelWords = (r: { channel: Channel; also?: Channel[]; place?: string | null }): string => [r.channel, ...(r.also ?? [])].map((c) => (c === 'social' && r.place) || CHANNELS[c]).join(', ');
/** The screen that answers a conversation. */
export function deskScreen(channel: Channel, ref: string): { name: string; params: Record<string, string> } {
  return channel === 'telegram' ? { name: 'StaffInboxItem', params: { chat: ref } } : channel === 'email' ? { name: 'StaffMailItem', params: { id: ref } } : channel === 'chat' ? { name: 'StaffChatItem', params: { id: ref } } : channel === 'support' ? { name: 'StaffCardholdersItem', params: { id: ref } }
    : channel === 'lead' ? { name: 'StaffLeadsItem', params: { id: ref } } : channel === 'case' ? { name: 'StaffCases', params: { id: ref } } : { name: 'StaffSocial', params: { msg: ref } };
}
/** "Send and next": the next one below this that waits, else the first that waits. */
export function nextUp(rows: Thread[], channel: string, ref: string): Thread | null {
  const me = (r: Thread) => (r.channel === channel && r.ref === ref) || !!r.refs?.includes(`${channel}:${ref}`), here = rows.findIndex(me);
  return (here >= 0 ? rows.slice(here + 1).find((r) => r.since) : undefined) ?? rows.find((r) => r.since && !me(r)) ?? null;
}

// ---- To do
export interface Todo { id: string; title: string; url: string | null; source: string; due: string | null; created_at: string; done_at: string | null; held: string | null }
const today = (now: number) => isoDay(now);
export const isLate = (t: Pick<Todo, 'due' | 'done_at'>, now = Date.now()): boolean => !!t.due && !t.done_at && t.due < today(now);
/** Late first, then by the day they are due, then the newest. */
export const todoOrder = (a: Todo, b: Todo): number => (a.due ?? '9999').localeCompare(b.due ?? '9999') || b.created_at.localeCompare(a.created_at);
export const dueIs = (t: Todo, v: string, now = Date.now()): boolean => (v === 'late' ? isLate(t, now) : v === 'today' ? t.due === today(now) : v === 'later' ? !!t.due && t.due > today(now) : v === 'none' ? !t.due : true);
export const dueWords = (t: Pick<Todo, 'due'>): string => (t.due ? `due ${dueDay(t.due)}` : '');

// ---- Cardholders
export const holderName = (c: { email: string | null; telegram?: string | null; erased_at?: string | null; merged_into?: string | null }): string => c.email ?? (c.telegram ? `@${c.telegram}` : c.erased_at ? 'Deleted account' : c.merged_into ? 'Joined account' : 'Telegram cardholder');

// ---- the weeks of the social queue, in the time zone every time on the screen has
const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const dayAt = (iso: string): string => today(Date.parse(iso));
export const addDays = (day: string, n: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86400000).toISOString().slice(0, 10);
/** The Monday of the week an instant falls in. */
export const weekOf = (iso: string): string => { const d = dayAt(iso); return addDays(d, -((new Date(`${d}T00:00:00Z`).getUTCDay() + 6) % 7)); };
export const dayOf = (day: string, name = false): string => { const d = new Date(`${day}T00:00:00Z`); return `${name ? `${DAYS[d.getUTCDay()]!.slice(0, 3)} ` : ''}${MONTHS[d.getUTCMonth()]} ${d.getUTCDate()}`; };
