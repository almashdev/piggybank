import 'server-only';
import { cookies } from 'next/headers';
import { call } from '@/lib/db/repo';
import { dailyKey, visitorId } from './public';

// Referral partners. /r/<code> leaves the code in a first-party cookie; what the visitor then does (a Telegram start,
// an email form, a new account) is tied to that partner here, once. ported in shape from carmacars s/referral.
export const REF_COOKIE = 'pb_ref';
/** The channel link (/r/ref_x) this browser came through, for the growth desk. */
export const CHANNEL_COOKIE = 'pb_ch';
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
  try {
    const jar = await cookies(), v = jar.get(CHANNEL_COOKIE)?.value;
    if (ref) await call('channel_attach', { p_code: v && /^ref_[a-z0-9]{1,16}$/.test(v) ? v : null, p_kind: kind, p_ref: ref, p_vid: (jar.get('pb_c')?.value === 'no' ? null : await visitorId()) ?? (await dailyKey()) });
  } catch { /* the same */ }
}
