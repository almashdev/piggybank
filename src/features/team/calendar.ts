// The calendar file of an interview, a townhall or a call about the licence (kit calendar/ics). Pure: the email to an applicant, the website and the app share it.
import { buildIcs, type IcsMethod } from '@almash/kit/src/calendar/ics.ts';

export interface Meeting { id: string; at: string; minutes: number; title: string; where?: string | null; about?: string | null }
/** "Name <mail>" as the organizer of an invite. */
export function organizer(from: string): { name: string; email: string } {
  const m = /^(.*?)\s*<([^<>]+)>$/.exec(from.trim());
  return m ? { name: m[1]!.replace(/"/g, '') || 'PiggyBank', email: m[2]! } : { name: 'PiggyBank', email: from.trim() };
}
/** With `to` it is an invite for that person (REQUEST), or its end (CANCEL): the same id and a higher number each time, so a calendar moves the
 *  entry and never makes a second one. Without `to` it is a file to add to one's own calendar. */
export function meetingFile(kind: 'interview' | 'townhall' | 'call', m: Meeting, from: string, to?: { name: string; email: string }, cancel = false, now = new Date()): string {
  const start = new Date(m.at), method: IcsMethod = !to ? 'PUBLISH' : cancel ? 'CANCEL' : 'REQUEST';
  return buildIcs({ method, uid: `${kind}-${m.id}@piggybank.cards`, sequence: Math.floor(now.getTime() / 1000), stamp: now, start, end: new Date(start.getTime() + m.minutes * 60_000),
    summary: m.title, description: m.about ?? undefined, location: m.where ?? undefined, organizer: organizer(from), attendee: to, prodId: '-//PiggyBank//Team//EN' });
}
/** The email attachment of a stored calendar text; its own METHOD line says what it is. */
export function calendarAttachment(ics: string): { filename: string; content: string; content_type: string } {
  return { filename: 'invite.ics', content: Buffer.from(ics, 'utf8').toString('base64'), content_type: `text/calendar; method=${/^METHOD:([A-Z]+)/m.exec(ics)?.[1] ?? 'PUBLISH'}; charset=UTF-8` };
}
