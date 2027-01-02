import 'server-only';
import { meetingFile } from '@/features/team/calendar';
import { env } from '@/lib/server/env';

type Read = <T>(tier: 'admin' | 'staff', name: string) => Promise<T>;
/** A planned interview (Admins) or townhall (the team) as a file for one's own calendar; the database decides who may read it. */
export async function calendarFile(read: Read, kind: 'interview' | 'townhall', id: string): Promise<{ body: Uint8Array; contentType: string; name: string } | null> {
  let ics: string | null = null;
  if (kind === 'interview') {
    const i = (await read<Array<{ id: string; name: string; title: string; starts_at: string; minutes: number; place: string; status: string }>>('admin', 'interviews')).find((x) => x.id === id && x.status === 'planned');
    if (i) ics = meetingFile(kind, { id, at: i.starts_at, minutes: i.minutes, title: `Interview: ${i.name}, ${i.title}`, where: i.place }, env.emailFrom());
  } else {
    const t = (await read<Array<{ id: string; title: string; starts_at: string; link: string | null; agenda: string | null; status: string }>>('staff', 'townhalls')).find((x) => x.id === id && x.status === 'planned');
    if (t) ics = meetingFile(kind, { id, at: t.starts_at, minutes: 60, title: `Townhall: ${t.title}`, where: t.link, about: t.agenda }, env.emailFrom());
  }
  return ics ? { body: new TextEncoder().encode(ics), contentType: 'text/calendar; charset=utf-8', name: `piggybank-${kind}.ics` } : null;
}
/** The same as an answer of the website. */
export async function calendarAnswer(read: Read, kind: 'interview' | 'townhall', id: string): Promise<Response> {
  const f = await calendarFile(read, kind, id).catch(() => null);
  return f ? new Response(f.body as BodyInit, { headers: { 'content-type': f.contentType, 'content-disposition': `attachment; filename="${f.name}"`, 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } })
    : new Response('Not found.', { status: 404, headers: { 'cache-control': 'no-store' } });
}
