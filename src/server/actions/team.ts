'use server';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ipHash, read, requireAdmin, write } from '@/lib/server/session';
import { call, dbMessage } from '@/lib/db/repo';
import { at } from '@/features/card/format';
import { askToSign, readSignPage, sign, signUrl } from '../esign';
import { queueEmail } from '../mail';
import type { ActState } from './portal';

const rethrow = (e: unknown) => { if ((e as { digest?: string }).digest?.startsWith('NEXT_REDIRECT')) throw e; };
const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;

/** Invite an applicant to an interview, or move it. The person gets the time and the place by email. */
export async function saveInterview(_: ActState, fd: FormData): Promise<ActState> {
  try {
    const r = await write<{ id: string; to: string; name: string; title: string; at: string; minutes: number; place: string }>('admin', 'interview_save', { id: str(fd, 'id'), application: str(fd, 'application'), at: str(fd, 'at'), minutes: str(fd, 'minutes'), place: str(fd, 'place') });
    await queueEmail('interview_invite', r.to, { name: r.name, role: r.title, when: `${at(r.at)}, Toronto time`, minutes: r.minutes, place: r.place }, `interview:${r.id}:${r.at}:${r.place}`);
    revalidatePath('/admin/careers');
    return { ok: `Saved. ${r.name} gets the time and place by email.` };
  } catch (e) { rethrow(e); return { error: dbMessage(e) }; }
}
/** Cancel an interview: the person is told. */
export async function cancelInterview(_: ActState, fd: FormData): Promise<ActState> {
  try {
    const id = str(fd, 'id'), r = await write<{ to: string; name: string; title: string; at: string }>('admin', 'interview_result', { id, cancel: true });
    await queueEmail('interview_cancelled', r.to, { name: r.name, role: r.title, when: `${at(r.at)}, Toronto time` }, `interview:${id}:cancelled`);
    revalidatePath('/admin/careers');
    return { ok: `Cancelled. ${r.name} is told by email.` };
  } catch (e) { rethrow(e); return { error: dbMessage(e) }; }
}

/** Send a published document to one person: their name and the fields go in, and a private link goes out by email. */
export async function sendDocument(_: ActState, fd: FormData): Promise<ActState> {
  const s = await requireAdmin('/admin/documents'), kind = str(fd, 'kind'), name = str(fd, 'name'), email = str(fd, 'email').toLowerCase(), subject = str(fd, 'subject') || name;
  if (name.length < 2 || !EMAIL.test(email)) return { error: 'Enter the full name and a valid email address of the person who signs.' };
  const fields: Record<string, string> = { name, email, date: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: 'long', day: 'numeric' }) };
  for (const [k, v] of fd.entries()) if (k.startsWith('f:') && typeof v === 'string') fields[k.slice(2)] = v.trim();
  try {
    const doc = (await read<{ agreements: Array<{ kind: string; title: string }> }>('admin', 'esign')).agreements.find((a) => a.kind === kind);
    if (!doc) return { error: 'Choose a document first.' };
    const r = await askToSign({ staffId: s.staff_id, kind, subject, signerName: name, signerEmail: email, fields, expiresIn: '14 days' });
    await queueEmail('sign_request', email, { name, title: doc.title, link: signUrl(r.token) }, `sign:${r.id}`);
    revalidatePath('/admin/documents');
    return { ok: `Sent to ${name}. The link works for 14 days. You can also pass it on yourself; it is shown once:`, secret: signUrl(r.token) };
  } catch (e) { rethrow(e); return { error: e instanceof Error && e.message.startsWith('The agreement needs a value') ? e.message.replace('The agreement', 'The document') : dbMessage(e) }; }
}

/** The signer presses Sign. The page's own text key goes with it, so nobody signs a text other than the one they read. */
export async function signDocument(_: ActState, fd: FormData): Promise<ActState> {
  const token = str(fd, 'token');
  try {
    if (!(await call<boolean>('rate_check', { p_key: `sign:${await ipHash()}`, p_limit: 20, p_window: '10 minutes' }))) return { error: 'That was a lot of tries. Wait a few minutes, then sign again.' };
    const f = await readSignPage(token);
    if (!f) return { error: 'This link is not valid any more. Ask us for a new one.' };
    const h = await headers();
    const r = await sign(token, f, { method: 'typed', signedName: str(fd, 'signed_name'), consent: fd.get('consent') === 'on', contentSha256: str(fd, 'content'), ip: await ipHash(), userAgent: (h.get('user-agent') ?? '').slice(0, 300) });
    if (!r.ok) return { error: r.message };
  } catch (e) { rethrow(e); return { error: dbMessage(e) }; }
  redirect(`/sign/${token}`);
}
