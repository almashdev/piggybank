import 'server-only';
import { at } from '@/features/card/format';
import { queueEmail } from './mail';

// An interview with an applicant, from the website or the app: the database saves it, then the person hears by email.
type Write = <T>(name: 'interview_save' | 'interview_result', p: Record<string, unknown>) => Promise<T>;
/** Invite someone (`application`), or move an interview (`id`). The time is Toronto time. */
export async function planInterview(write: Write, field: (key: 'id' | 'application' | 'at' | 'minutes' | 'place') => string): Promise<string> {
  const r = await write<{ id: string; to: string; name: string; title: string; at: string; minutes: number; place: string }>('interview_save', { id: field('id'), application: field('application'), at: field('at'), minutes: field('minutes'), place: field('place') });
  await queueEmail('interview_invite', r.to, { name: r.name, role: r.title, when: `${at(r.at)}, Toronto time`, minutes: r.minutes, place: r.place }, `interview:${r.id}:${r.at}:${r.place}`);
  return `Saved. ${r.name} gets the time and place by email.`;
}
export async function stopInterview(write: Write, id: string): Promise<string> {
  const r = await write<{ to: string; name: string; title: string; at: string }>('interview_result', { id, cancel: true });
  await queueEmail('interview_cancelled', r.to, { name: r.name, role: r.title, when: `${at(r.at)}, Toronto time` }, `interview:${id}:cancelled`);
  return `Cancelled. ${r.name} is told by email.`;
}
