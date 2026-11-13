import 'server-only';
import { cookies } from 'next/headers';
import { call } from '@/lib/db/repo';

// Referral partners. /r/<code> leaves the code in a first-party cookie; what the visitor then does (a Telegram start,
// an email form, a new account) is tied to that partner here, once. ported in shape from carmacars s/referral.
export const REF_COOKIE = 'pb_ref';
export async function refCode(): Promise<string | null> {
  const v = (await cookies()).get(REF_COOKIE)?.value;
  return v && /^[a-z0-9]{4,20}$/.test(v) ? v : null;
}
/** Tie a visitor id, a new lead or a new account to the partner whose link this browser came through. Never throws. */
export async function refAttach(kind: 'visitor' | 'lead' | 'account', ref: string | null | undefined): Promise<void> {
  try {
    const code = await refCode();
    if (code && ref) await call('ref_attach', { p_code: code, p_kind: kind, p_ref: ref });
  } catch { /* attribution never breaks the form */ }
}
