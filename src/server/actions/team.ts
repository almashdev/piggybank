'use server';
import { revalidatePath } from 'next/cache';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { ipHash, read, requireAdmin, write } from '@/lib/server/session';
import { call, dbMessage } from '@/lib/db/repo';
import { readSignPage, sendToSign, sign } from '../esign';
import { planInterview, stopInterview } from '../interviews';
import { teamCall, type Call } from '../calls';
import type { ActState } from './portal';

const rethrow = (e: unknown) => { if ((e as { digest?: string }).digest?.startsWith('NEXT_REDIRECT')) throw e; };
const str = (fd: FormData, k: string) => String(fd.get(k) ?? '').trim();

/** Invite an applicant to an interview, or move it. The person gets the time and the place by email. */
export async function saveInterview(_: ActState, fd: FormData): Promise<ActState> {
  try { const ok = await planInterview((name, p) => write('admin', name, p), (k) => str(fd, k)); revalidatePath('/admin/careers'); return { ok }; } catch (e) { rethrow(e); return { error: dbMessage(e) }; }
}
/** Cancel an interview: the person is told. */
export async function cancelInterview(_: ActState, fd: FormData): Promise<ActState> {
  try { const ok = await stopInterview((name, p) => write('admin', name, p), str(fd, 'id')); revalidatePath('/admin/careers'); return { ok }; } catch (e) { rethrow(e); return { error: dbMessage(e) }; }
}

/** The team moves (Toronto time) or cancels a call about the licence: the guest is told. */
export async function changeTeamCall(_: ActState, fd: FormData): Promise<ActState> {
  try { const ok = await teamCall((p) => write<Call>('staff', 'licence_call', p), { id: str(fd, 'id'), at: str(fd, 'at'), cancel: fd.get('cancel') === '1' }); revalidatePath(`/staff/leads/${str(fd, 'lead')}`); return { ok }; } catch (e) { rethrow(e); return { error: dbMessage(e) }; }
}

/** Send a published document to one person: their name and the fields go in, and a private link goes out by email. */
export async function sendDocument(_: ActState, fd: FormData): Promise<ActState> {
  const s = await requireAdmin('/admin/documents');
  const fields = [...fd.entries()].flatMap(([k, v]): Array<[string, string]> => (k.startsWith('f:') && typeof v === 'string' ? [[k.slice(2), v]] : []));
  try {
    const r = await sendToSign(s.staff_id, () => read('admin', 'esign'), { kind: str(fd, 'kind'), name: str(fd, 'name'), email: str(fd, 'email'), subject: str(fd, 'subject') }, fields);
    if ('error' in r) return r;
    revalidatePath('/admin/documents');
    return { ok: r.ok, secret: r.link };
  } catch (e) { rethrow(e); return { error: dbMessage(e) }; }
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
