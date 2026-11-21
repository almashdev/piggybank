// Crypto funding: the rate source and the deposit addresses (a unique address per person and per asset), with a fake.
// The processor is not chosen yet (open question 2), so the live client fails closed. Rates are USD per coin; the 4%
// fee is never folded into the rate (the database adds it on its own line).
import { createHash } from 'node:crypto';

export interface FundingProvider {
  readonly name: string;
  rate(symbol: string): Promise<{ usd: number; source: string }>;
  address(holderId: string, assetId: string): Promise<{ address: string; ref: string }>;
}
export class FundingDown extends Error {}

// fixed test rates, so quotes in tests and local work are stable
const TEST_RATES: Record<string, number> = { USDT: 1, USDC: 1, BTC: 68000, ETH: 3000, SOL: 150, TRX: 0.2, BNB: 600, LTC: 80, DOGE: 0.15, TON: 5, XRP: 0.6 };
export function fakeFunding(): FundingProvider {
  return {
    name: 'fake',
    async rate(symbol) { const r = TEST_RATES[symbol]; if (!r) throw new FundingDown(`no test rate for ${symbol}`); return { usd: r, source: 'test rates' }; },
    async address(holderId, assetId) {
      const x = createHash('sha256').update(`fake-funding:${holderId}:${assetId}`).digest('hex').toUpperCase();
      return { address: `TEST${x.slice(0, 30)}`, ref: `fake_${x.slice(30, 42).toLowerCase()}` };
    }
  };
}
export function liveFunding(): FundingProvider {
  const no = async (): Promise<never> => { throw new FundingDown('The funding processor is not connected yet.'); };
  return { name: 'live', rate: no, address: no };
}
export const fundingFor = (mode: string): FundingProvider | null => (mode === 'fake' ? fakeFunding() : mode === 'live' ? liveFunding() : null);
