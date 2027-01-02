import 'server-only';
import { callWhen, guestName } from '@/features/calls/times';
import { meetingFile } from '@/features/team/calendar';
import { hmacHex, safeEqual } from '@/lib/crypto/enc';
import { call } from '@/lib/db/repo';
import { env } from '@/lib/server/env';
import { queueEmail } from './mail';
import type { CallBlock } from './mobile-public-blocks';

// A call about the licence: a business books it on the licensing page (website or app), moves or cancels it with its private link, and the
// team sees it on the lead. The database holds the rules (0149); the emails, with the entry for the calendar, go out from here.
export interface Call { id: string; lead_id: string; at: string; minutes: number; tz: string; status: 'planned' | 'cancelled'; over: boolean; name: string | null; to: string; link: string | null; created?: boolean; same?: boolean }
export interface Slots { on: boolean; minutes: number; slots: string[] }

/** The available times of the next two weeks (`except`: as if this call was not there, to move it). A failed read shows no form. */
export const callSlots = (except?: string): Promise<Slots> => call<Slots>('call_slots', except ? { p_except: except } : {}).catch(() => ({ on: false, minutes: 30, slots: [] }));

// the private link: the id of the call and an HMAC over it, so nobody opens another person's call by guessing
const sign = (id: string) => hmacHex(env.cookieSecret(), `call:${id}`).slice(0, 32);
export const callPath = (id: string) => `/call/${id}.${sign(id)}`;
const idOf = (token: string): string | null => { const m = /^([0-9a-f-]{36})\.([0-9a-f]{32})$/.exec(token); return m && safeEqual(sign(m[1]!), m[2]!) ? m[1]! : null; };
export async function readCall(token: string): Promise<Call | null> { const id = idOf(token); return id ? call<Call | null>('call_get', { p_id: id }) : null; }

const entry = (c: Call, to?: { name: string; email: string }, cancel = false) =>
  meetingFile('call', { id: c.id, at: c.at, minutes: c.minutes, title: 'Call with PiggyBank about the licence', where: c.link, about: `Move or cancel the call: ${env.origin()}${callPath(c.id)}` }, env.emailFrom(), to, cancel);
/** The entry as a file, for the button on the private page. */
export const callFile = (c: Call): string => entry(c);
export const callVars = (c: Call) => ({ name: guestName(c.name), when: callWhen(c.at, c.tz), minutes: c.minutes, place: c.link ?? 'The link is on the page of your call.', link: `${env.origin()}${callPath(c.id)}` });
/** The call as the app draws it, with the times it can move to. */
export async function callBlock(c: Call): Promise<CallBlock> {
  const on = c.status === 'planned' && !c.over;
  return { t: 'call', minutes: c.minutes, slots: on ? (await callSlots(c.id)).slots : [], call: { token: callPath(c.id).slice(6), at: c.at, tz: c.tz, status: c.status, over: c.over, link: c.link } };
}
/** The guest hears what happened. The minute in the key: a move there and back is told again, a second press is not. */
async function tell(c: Call, what: 'booked' | 'moved' | 'cancelled'): Promise<void> {
  await queueEmail(`call_${what}`, c.to, callVars(c), `call:${c.id}:${what}:${c.at}:${Math.floor(Date.now() / 60_000)}`, null, entry(c, { name: guestName(c.name) ?? c.to, email: c.to }, what === 'cancelled'));
}

/** The one answer to a booking. It is the same when the address had a call already (its email goes out again), so the form tells nobody who has one. */
export const BOOKED = 'Check your email: it has the time of your call, the video link, and the page where you move or cancel it. One address has one call at a time, so if you had a call already, the email is about that one.';
/** Books the call and sends its email. `refused`: the words for the form. */
export async function bookCall(p: Record<string, unknown>): Promise<{ refused: string } | { lead: string | null }> {
  const c = await call<(Call & { again?: boolean; refused?: undefined }) | { refused: string }>('call_book', { p });
  if (c.refused !== undefined) return { refused: c.refused };
  if (c.again) {   // once an hour at most
    await queueEmail('call_booked', c.to, callVars(c), `call:${c.id}:again:${Math.floor(Date.now() / 3_600_000)}`, null, entry(c, { name: guestName(c.name) ?? c.to, email: c.to })).catch(() => undefined);
    return { lead: null };
  }
  // the call stands: a failed email must not send the person back to the form
  await tell(c, 'booked').catch(() => call('site_error_log', { p: { kind: 'server', path: '/licensing', message: 'The email of a booked call could not be queued' } }).catch(() => undefined));
  return { lead: c.created ? c.lead_id : null };
}
/** The guest moves the call to an available time, or cancels it. Null: the link is not valid. */
export async function changeCall(token: string, to: { at?: string; cancel?: boolean }): Promise<Call | null> {
  const id = idOf(token);
  if (!id) return null;
  const c = await call<Call>('call_change', { p_id: id, p_at: to.at ?? null, p_cancel: to.cancel === true });
  if (!c.same) await tell(c, to.cancel ? 'cancelled' : 'moved');
  return c;
}
/** The team moves or cancels it (`at` is Toronto time): through the door, so the database checks the role. */
export async function teamCall(write: (p: Record<string, unknown>) => Promise<Call>, p: { id: string; at?: string; cancel?: boolean }): Promise<string> {
  const c = await write(p.cancel ? { id: p.id, cancel: true } : { id: p.id, at: p.at ?? '' }), who = c.name ?? 'The guest';
  if (c.same) return 'That is already its time.';
  await tell(c, p.cancel ? 'cancelled' : 'moved');
  return `${p.cancel ? 'Cancelled' : 'Moved'}. ${who} is told by email.`;
}
