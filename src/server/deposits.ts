import 'server-only';
import { call } from '@/lib/db/repo';
import { symbolOf } from '@/integrations/funding';
import { screenerFor, type Verdict } from '@/integrations/screening';
import { issuerState } from './account';

// One way in for every deposit notice (the issuer's deposit.seen, or a fallback processor's webhook): screen it, then
// let the database decide (credit, wait for confirmations, or hold with a case). Screening: the issuer's own verdict
// when it gives one, plus our AMLBot check as a second layer while card_screening_second_layer is on (the default).
// The worse verdict wins; a check that fails leaves the deposit pending, never credited.
const RANK: Record<string, number> = { clear: 0, pending: 1, review: 2, blocked: 3 };
export const worse = (a: string, b: string) => (RANK[b]! > RANK[a]! ? b : a);
export interface Seen { asset: string; address: string; tx_hash: string; amount: string; confirmations: number; from?: string; issuerScreening?: Verdict }
export async function depositSeen(n: Seen, provider: string, rate: (symbol: string) => Promise<{ usd: number } | null>): Promise<{ status?: string }> {
  const mode = (await issuerState()).mode;
  const second = await call<{ card_screening_second_layer?: boolean }>('public_settings').then((s) => s.card_screening_second_layer !== false).catch(() => true);
  let verdict: string = n.issuerScreening ?? 'pending';
  const s = second || !n.issuerScreening ? screenerFor(mode) : null;
  if (s) {
    try { const r = await s.check({ asset: n.asset, address: n.address, tx_hash: n.tx_hash, amount: n.amount, from: n.from }); verdict = n.issuerScreening ? worse(n.issuerScreening, r.verdict) : r.verdict; }
    catch { verdict = 'pending'; }
  }
  const live = await rate(symbolOf(n.asset)).catch(() => null);
  return call<{ status?: string }>('fund_deposit_seen', { p: { asset: n.asset, address: n.address, tx_hash: n.tx_hash, amount: n.amount, confirmations: n.confirmations, screening: verdict,
    from: n.from ?? null, live_rate: live ? String(live.usd) : null, provider: mode === 'fake' ? 'fake' : provider } });
}
