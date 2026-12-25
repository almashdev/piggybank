import 'server-only';
import { call } from '@/lib/db/repo';
import { forEachRow } from '@/lib/each';
import { symbolOf, type DepositNotice } from '@/integrations/funding';
import { chainHash, combined, screenerFor, type Verdict } from '@/integrations/screening';
import { issuerState } from './account';

// One way in for every deposit notice (the issuer's deposit.seen, or a fallback processor's webhook): screen it, then
// let the database decide (credit, wait for confirmations, or hold with a case). Screening: the issuer's own verdict
// when it gives one, plus our AMLBot check as a second layer while card_screening_second_layer is on (the default).
// The worse verdict wins; a check that fails leaves the deposit pending, never credited. The issuer's own verdict is kept
// with the deposit (fund_deposit.issuer_screening), so every later look starts from it.
export interface Seen extends Omit<DepositNotice, 'ref'> { issuerScreening?: Verdict | null }
export async function depositSeen(n: Seen, provider: string, rate: (symbol: string) => Promise<{ usd: number } | null>): Promise<{ status?: string }> {
  const mode = (await issuerState()).mode;
  const second = await call<{ card_screening_second_layer?: boolean }>('public_settings').then((s) => s.card_screening_second_layer !== false).catch(() => true);
  const s = second || !n.issuerScreening ? screenerFor(mode) : null;
  const hash = chainHash(n);
  const ours = !s ? null : !hash ? 'pending' : await s.check({ asset: n.asset, address: n.address, tx_hash: hash, amount: n.amount, from: n.from }).then((r) => r.verdict, () => 'pending' as const);
  const live = await rate(symbolOf(n.asset)).catch(() => null);
  return call<{ status?: string }>('fund_deposit_seen', { p: { asset: n.asset, address: n.address, tx_hash: n.tx_hash, amount: n.amount, confirmations: n.confirmations, screening: combined(n.issuerScreening, ours), issuer_screening: n.issuerScreening ?? null,
    from: n.from ?? null, output_index: n.output_index ?? null, chain_hash: n.chain_hash ?? null, provider_id: n.provider_id ?? null, attention: n.attention ?? null, live_rate: live ? String(live.usd) : null, provider: mode === 'fake' ? 'fake' : provider } });
}

/** Every minute: confirmed top-ups that still wait for a screening result or a rate are looked at again, and a person who
 *  chooses between "credit it" and "send it back" sees today's rate (the database refuses a rate older than 5 minutes). */
export async function fundWaiting(rate: (symbol: string) => Promise<{ usd: number } | null>): Promise<number> {
  const w = await call<{ again: Array<Seen & { output_index: number | null }>; symbols: string[] }>('fund_waiting');
  for (const s of w.symbols) { const r = await rate(s).catch(() => null); if (r) await call('fund_rate_put', { p_symbol: s, p_rate: r.usd }); }
  await forEachRow(w.again, async (d) => { await depositSeen({ ...d, output_index: d.output_index ?? undefined }, 'again', rate); });
  return w.again.length + w.symbols.length;
}
