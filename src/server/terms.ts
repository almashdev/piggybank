import 'server-only';
import { cache } from 'react';
import { call } from '@/lib/db/repo';

/** The live rules of the card, as the public pages print them (app.terms_public). */
export interface TermsData {
  version: string; notice_days: number; point_cents: number; expiry_months: number; unlock_days: number; min_redeem: number; undo_min: number; daily_review: number; concierge_x: number; merch_x: number;
  referral_pay_days: number; referral_due_days: number; referral_active_usd: number; fee_bps: number; fx: string; physical_usd: number; physical_first_usd: number; dispute_days: number;
  case_reply_hours: number; case_decision_bdays: number; quote_min: number; rate_move_pct: number; pause_max_days: number; recovery_hold_hours: number; grace_days: number; wind_down_days: number; wind_down_months: number;
  delete_hold_days: number; address_days: number; custody: string; security_contact: string; networks: string[]; no_points: string[];
  tiers: Array<{ name: string; rate: number; cap: number | null; price_cents: number | null; one_time: boolean; term_days: number | null; spend_cents: number; support_hours: number; referral_bps: number; tx_cents: number; day_cents: number; month_cents: number }>;
  changes: Array<{ at: string; what: string; old: string | null; new: string | null; coming: boolean }>;
}
type Raw = Omit<TermsData, 'no_points'> & { no_points: Array<{ mcc: string; reason: string }> };
/** One line per reason with its category codes: "Gambling (7800, 7801)". */
export const noPoints = (rows: Raw['no_points']): string[] => {
  const by = new Map<string, string[]>();
  for (const r of rows) by.set(r.reason, [...(by.get(r.reason) ?? []), r.mcc]);
  return [...by].map(([reason, codes]) => `${reason} (${codes.length > 1 ? 'categories' : 'category'} ${codes.join(', ')})`);
};
export const termsData = cache(async (): Promise<TermsData | null> => {
  const t = await call<Raw>('terms_public').catch(() => null);
  return t && { ...t, no_points: noPoints(t.no_points) };
});
