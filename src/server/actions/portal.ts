'use server';
import { revalidatePath } from 'next/cache';
import { dbMessage } from '@/lib/db/repo';
import { write } from '@/lib/server/session';
import { hashPassword, newSetupPassword } from '@/lib/auth/password';
import { queueEmail } from '../mail';
import { sendTelegramQueue } from '../jobs';

export type ActState = { ok?: string; error?: string; secret?: string } | null;
const TIERS = new Set(['staff', 'admin', 'super']);

/** One action for every portal form: hidden fields _tier, _name and _path say which door call to make; the other
 *  fields become its arguments (n:x is a number, b:x a boolean, j:x JSON). The database decides whether it is allowed. */
export async function act(_: ActState, fd: FormData): Promise<ActState> {
  const tier = String(fd.get('_tier') ?? ''), name = String(fd.get('_name') ?? ''), path = String(fd.get('_path') ?? '/staff');
  if (!TIERS.has(tier) || !/^[a-z][a-z0-9_]{1,62}$/.test(name)) return { error: 'That action is not available.' };
  const p: Record<string, unknown> = {};
  for (const [k, raw] of fd.entries()) {
    if (k.startsWith('_') || k.startsWith('$') || typeof raw !== 'string') continue;
    if (k.startsWith('n:')) { if (raw.trim() === '' || Number.isNaN(Number(raw))) return { error: 'Enter a number.' }; p[k.slice(2)] = Number(raw); }
    else if (k.startsWith('b:')) p[k.slice(2)] = raw === 'true' || raw === 'on';
    else if (k.startsWith('j:')) { try { p[k.slice(2)] = JSON.parse(raw); } catch { return { error: 'That value is not in the allowed form.' }; } }
    else p[k] = raw;
  }
  try {
    const out = await write<{ email?: string; body?: string } | null>(tier as 'staff', name, p);
    if (name === 'inbox_reply') await sendTelegramQueue(5).catch(() => 0);
    if (name === 'cardholder_reply' && out?.email) await queueEmail('cardholder_support_reply', out.email, { body: out.body });
  } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith('NEXT_REDIRECT')) throw e;
    return { error: dbMessage(e) };
  }
  if (path.startsWith('/')) revalidatePath(path);
  return { ok: String(fd.get('_done') ?? 'Saved.') };
}

/** Invite a team member: the first password is made here, shown once to the inviter, and never emailed. */
export async function inviteStaff(_: ActState, fd: FormData): Promise<ActState> {
  const email = String(fd.get('email') ?? '').trim().toLowerCase(), name = String(fd.get('name') ?? '').trim(), role = String(fd.get('role') ?? 'support');
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/.test(email) || !name) return { error: 'Enter a name and a valid email address.' };
  const secret = newSetupPassword();
  try {
    await write('super', 'staff_invite', { email, name, role, password_hash: await hashPassword(secret) });
    await queueEmail('staff_invite', email, { name });
  } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith('NEXT_REDIRECT')) throw e;
    return { error: dbMessage(e) };
  }
  revalidatePath('/admin/staff');
  return { ok: `Invited ${name}. Pass this first password on yourself; it is shown once.`, secret };
}
