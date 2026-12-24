// Crypto funding: rates and deposit addresses (one per person and asset). The default and primary path is the card
// issuer itself (Blowfish: its deposit address per person and coin, its rate, its deposit webhook, see the issuer
// adapter's depositAddress / depositRate and the deposit.seen event). BTCPay Server, NOWPayments and OxaPay are optional
// fallback adapters, off unless FUNDING_FALLBACKS names them. The 4% fee and the quote are the database's (_fund_math);
// the fee is never folded into the rate. Every deposit is screened (src/integrations/screening) before it is credited.
import type { IssuerAdapter } from '../issuer/adapter.ts';
import { btcpay } from './btcpay.ts';
import { nowpayments } from './nowpayments.ts';
import { oxapay } from './oxapay.ts';

/** tx_hash names the transfer and never changes between notices; chain_hash is the transaction on chain when tx_hash is the
 *  processor's own id; output_index tells two outputs of one transaction apart; attention: a person has to look at it. */
export interface DepositNotice { asset: string; address: string; tx_hash: string; amount: string; confirmations: number; from?: string; output_index?: number; chain_hash?: string; provider_id?: string; attention?: string }
export interface FundingProvider {
  readonly name: string;
  /** which assets this processor takes, e.g. btc-bitcoin, usdt-trc20 */
  handles(assetId: string): boolean;
  rate(symbol: string): Promise<{ usd: number; source: string }>;
  address(holderId: string, assetId: string): Promise<{ address: string; ref: string }>;
  /** a processor's signed deposit notice: checked on the raw body, fails closed */
  verifyWebhook?(headers: Record<string, string>, raw: Buffer): boolean;
  parseWebhook?(raw: Buffer): DepositNotice | null;
}
export class FundingDown extends Error {}
export type Fetch = typeof fetch;
export type Env = Record<string, string | undefined>;

/** The issuer as the funding provider. The issuer knows the person by its own cardholder id (issuerRef). */
export function issuerFunding(a: IssuerAdapter, issuerRef: (holderId: string) => Promise<string | null>): FundingProvider | null {
  if (!a.depositAddress || !a.depositRate) return null;
  return {
    name: a.name, handles: () => true,
    rate: (symbol) => a.depositRate!(symbol),
    async address(holderId, assetId) {
      const ref = await issuerRef(holderId);
      if (!ref) throw new FundingDown('The cardholder is not at the issuer yet. Try again in a minute.');
      return a.depositAddress!({ cardholderId: ref, asset: assetId });
    }
  };
}
/** The optional fallbacks the server's env switches on (FUNDING_FALLBACKS=btcpay,nowpayments,oxapay), each only with its keys. */
export function fallbackProviders(env: Env = process.env, f: Fetch = fetch): FundingProvider[] {
  const on = new Set((env.FUNDING_FALLBACKS ?? '').split(',').map((x) => x.trim()).filter(Boolean));
  return [on.has('btcpay') ? btcpay(env, f) : null, on.has('nowpayments') ? nowpayments(env, f) : null, on.has('oxapay') ? oxapay(env, f) : null].filter((p): p is FundingProvider => p !== null);
}
/** The issuer first; a fallback only for an asset the issuer refuses or while it is down (and only when switched on). */
export function chain(list: FundingProvider[]): FundingProvider | null {
  if (!list.length) return null;
  const first = async <T>(ps: FundingProvider[], run: (p: FundingProvider) => Promise<T>): Promise<T> => {
    let last: unknown = new FundingDown('No funding processor takes this coin right now.');
    for (const p of ps) { try { return await run(p); } catch (e) { last = e; } }
    throw last instanceof Error ? last : new FundingDown(String(last));
  };
  return {
    name: list.map((p) => p.name).join('+'),
    handles: (a) => list.some((p) => p.handles(a)),
    rate: (symbol) => first(list, (p) => p.rate(symbol)),
    address: (holderId, assetId) => first(list.filter((p) => p.handles(assetId)), (p) => p.address(holderId, assetId))
  };
}
/** The processor behind a fallback webhook path (/api/webhooks/funding/<name>), only when it is switched on. */
export const webhookProvider = (name: string, env: Env = process.env, f: Fetch = fetch): FundingProvider | null =>
  fallbackProviders(env, f).find((p) => p.name === name && p.verifyWebhook && p.parseWebhook) ?? null;
export const isBitcoin = (assetId: string) => /^btc-(bitcoin|lightning|btc)$/.test(assetId);
export const symbolOf = (assetId: string) => (assetId.split('-')[0] ?? '').toUpperCase();
