// NOWPayments, the hosted gateway for coins and stablecoins other than BTC. Needs NOWPAYMENTS_API_KEY and
// NOWPAYMENTS_IPN_SECRET. Each address is a payment of NOWPayments tied to the person (order_id = the holder and the
// asset); its IPN notices are signed with HMAC-SHA512 over the body with sorted keys (header x-nowpayments-sig).
import type { DepositNotice, Env, Fetch, FundingProvider } from './index.ts';
import { FundingDown, isBitcoin } from './index.ts';
import { hmacOk, sortedJson } from './hmac.ts';

// our asset ids to NOWPayments currency codes
const CODES: Record<string, string> = { 'usdt-trc20': 'usdttrc20', 'usdt-erc20': 'usdterc20', 'usdt-bep20': 'usdtbsc', 'usdt-solana': 'usdtsol', 'usdt-ton': 'usdtton', 'usdc-erc20': 'usdc', 'usdc-solana': 'usdcsol',
  'usdc-base': 'usdcbase', 'eth-ethereum': 'eth', 'sol-solana': 'sol', 'trx-tron': 'trx', 'ton-ton': 'ton', 'ltc-litecoin': 'ltc', 'bnb-bep20': 'bnbbsc', 'doge-dogecoin': 'doge', 'xrp-xrp': 'xrp' };
export const nowCode = (assetId: string) => CODES[assetId] ?? null;
const ASSET = Object.fromEntries(Object.entries(CODES).map(([a, c]) => [c, a]));

export function nowpayments(env: Env, f: Fetch): FundingProvider | null {
  const key = env.NOWPAYMENTS_API_KEY, base = (env.NOWPAYMENTS_URL ?? 'https://api.nowpayments.io').replace(/\/+$/, '');
  if (!key) return null;
  const api = async (path: string, body?: unknown) => {
    const r = await f(`${base}/v1${path}`, { method: body ? 'POST' : 'GET', headers: { 'x-api-key': key, 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new FundingDown(`NOWPayments answered ${r.status}`);
    return r.json() as Promise<Record<string, unknown>>;
  };
  return {
    name: 'nowpayments',
    handles: (a) => !isBitcoin(a) && nowCode(a) !== null,
    async rate(symbol) {
      const r = await api(`/estimate?amount=1&currency_from=${encodeURIComponent(symbol.toLowerCase())}&currency_to=usd`);
      const usd = Number(r.estimated_amount);
      if (!(usd > 0)) throw new FundingDown('NOWPayments gave no rate');
      return { usd, source: 'nowpayments' };
    },
    async address(holderId, assetId) {
      const code = nowCode(assetId);
      if (!code) throw new FundingDown(`NOWPayments does not take ${assetId}`);
      const r = await api('/payment', { price_amount: 10, price_currency: 'usd', pay_currency: code, order_id: `${holderId}:${assetId}`, order_description: 'PiggyBank card top-up', is_fixed_rate: false, is_fee_paid_by_user: false });
      const address = String(r.pay_address ?? '');
      if (address.length < 20) throw new FundingDown('NOWPayments gave no address');
      return { address, ref: `nowpayments:${String(r.payment_id ?? '')}`.slice(0, 80) };
    },
    verifyWebhook: (h, raw) => { try { return hmacOk('sha512', env.NOWPAYMENTS_IPN_SECRET, sortedJson(JSON.parse(raw.toString('utf8'))), h['x-nowpayments-sig']); } catch { return false; } },
    parseWebhook(raw): DepositNotice | null {
      const e = JSON.parse(raw.toString('utf8')) as { pay_address?: string; pay_currency?: string; actually_paid?: number | string; payment_status?: string; payin_hash?: string; payment_id?: number | string };
      const asset = ASSET[String(e.pay_currency ?? '').toLowerCase()];
      if (!asset || !e.pay_address || !e.actually_paid || Number(e.actually_paid) <= 0) return null;
      const id = String(e.payment_id ?? ''), st = String(e.payment_status);
      if (!/^\d{4,20}$/.test(id)) return null;
      // the payment id names the deposit in every notice: the chain hash is missing in the first ones. Only "finished" is
      // paid out to us; anything else with money in it that has stopped is for a person.
      return { asset, address: e.pay_address, tx_hash: `nowpay${id}`, provider_id: id, amount: String(e.actually_paid), confirmations: st === 'finished' ? 99 : 0,
        ...(e.payin_hash && e.payin_hash.length >= 8 ? { chain_hash: String(e.payin_hash).slice(0, 140) } : {}),
        ...(['partially_paid', 'failed', 'expired', 'refunded'].includes(st) ? { attention: `NOWPayments payment ${id} is ${st.replace('_', ' ')} with ${e.actually_paid} received` } : {}) };
    }
  };
}
