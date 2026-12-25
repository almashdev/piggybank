'use server';
import { revalidatePath } from 'next/cache';
import { dbMessage } from '@/lib/db/repo';
import { getSession, write } from '@/lib/server/session';
import { sendLeadEmail, type LeadEmailResult } from '@almash/kit/email';
import { investorDeps } from '@/server/investor';
import { publicSettings } from '@/server/public';
import { hashPassword, newSetupPassword } from '@/lib/auth/password';
import { randomToken, sha256hex } from '@/lib/crypto/enc';
import { env } from '@/lib/server/env';
import { queueEmail } from '../mail';
import { sendTelegramQueue } from '../jobs';

export type ActState = { ok?: string; error?: string; secret?: string } | null;
const TIERS = new Set(['staff', 'admin', 'super']);

/** One action for every portal form: hidden fields _tier, _name and _path say which door call to make; the other
 *  fields become its arguments (n:x is a number, b:x a boolean, j:x JSON). The database decides whether it is allowed. */
export async function act(_: ActState, fd: FormData): Promise<ActState> {
  const tier = String(fd.get('_tier') ?? ''), name = String(fd.get('_name') ?? ''), path = String(fd.get('_path') ?? '/staff');
  if (!TIERS.has(tier) || name === 'lead_email' || !/^[a-z][a-z0-9_]{1,62}$/.test(name)) return { error: 'That action is not available.' };
  const p: Record<string, unknown> = {};
  for (const [k, raw] of fd.entries()) {
    if (k.startsWith('_') || k.startsWith('$') || typeof raw !== 'string') continue;
    if (k.startsWith('n:')) { if (raw.trim() === '' || Number.isNaN(Number(raw))) return { error: 'Enter a number.' }; p[k.slice(2)] = Number(raw); }
    else if (k.startsWith('b:')) p[k.slice(2)] = raw === 'true' || raw === 'on';
    else if (k.startsWith('j:')) { try { p[k.slice(2)] = JSON.parse(raw); } catch { return { error: 'That value is not in the allowed form.' }; } }
    else p[k] = raw;
  }
  let say: string | undefined; // the database's own words say what happened (saved, or waiting for a second Admin)
  try {
    const out = await write<{ email?: string; body?: string; say?: string; notice?: string; waiting?: boolean } | null>(tier as 'staff', name, p);
    say = out?.say ?? out?.notice;
    if (name === 'inbox_reply') await sendTelegramQueue(5).catch(() => 0);
    if (name === 'cardholder_reply' && out?.email) await queueEmail('cardholder_support_reply', out.email, { body: out.body });
    if (out?.waiting) { if (path.startsWith('/')) revalidatePath(path); return { ok: 'Waiting for a second Admin. Nothing changes until they approve it.' }; }
  } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith('NEXT_REDIRECT')) throw e;
    return { error: dbMessage(e) };
  }
  if (path.startsWith('/')) revalidatePath(path);
  return { ok: say ?? String(fd.get('_done') ?? 'Saved.') };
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

/** Add a referral partner, or give one a new key. The key is part of the partner's private page link; it is made
 *  here, shown once to the Admin to pass on, and only its hash is stored. */
export async function savePartner(_: ActState, fd: FormData): Promise<ActState> {
  const id = String(fd.get('id') ?? ''), code = String(fd.get('code') ?? '').trim().toLowerCase(), key = randomToken(24);
  try {
    if (id) await write('admin', 'referral_partner_save', { id, key_hash: sha256hex(key) });
    else {
      const rate = Number(fd.get('rate_pct'));
      if (!/^[a-z0-9]{4,20}$/.test(code) || !Number.isFinite(rate)) return { error: 'Enter a code of 4 to 20 letters or digits and a rate.' };
      await write('admin', 'referral_partner_save', { code, name: String(fd.get('name') ?? ''), email: String(fd.get('email') ?? ''), rate_pct: rate, key_hash: sha256hex(key) });
    }
  } catch (e) {
    if ((e as { digest?: string }).digest?.startsWith('NEXT_REDIRECT')) throw e;
    return { error: dbMessage(e) };
  }
  revalidatePath('/admin/referrals');
  const c = id ? String(fd.get('code') ?? '') : code;
  return { ok: 'Saved. Pass this private page link on yourself; it is shown once:', secret: `${env.origin()}/partners/${c}/${key}` };
}

/** Email a lead from the site (kit lead-email): the email is made here, never in the browser. */
export async function emailLead(id: string, v: { subject: string; body: string }): Promise<LeadEmailResult> {
  const s = await getSession();
  if (!s) return { ok: false, message: 'Your session ended. Sign in again.' };
  const f = await publicSettings();
  return sendLeadEmail({ brand: { ...investorDeps().brand, footer: [f.legal_entity, f.postal_address].filter(Boolean).join(', ') || 'PiggyBank' }, id, subject: v.subject, body: v.body, from: s.name, send: (p) => write('staff', 'lead_email', p), refusal: dbMessage });
}
