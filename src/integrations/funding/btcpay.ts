// BTCPay Server (self-hosted, non-custodial) for BTC on chain and Lightning, through its Greenfield API. Needs
// BTCPAY_URL, BTCPAY_API_KEY, BTCPAY_STORE_ID and BTCPAY_WEBHOOK_SECRET. The keys of the wallet stay with the owner's
// own BTCPay (its xpub); this server only asks for a fresh receiving address and hears about payments.
import type { DepositNotice, Env, Fetch, FundingProvider } from './index.ts';
import { FundingDown } from './index.ts';
import { hmacOk } from './hmac.ts';

export function btcpay(env: Env, f: Fetch): FundingProvider | null {
  const base = env.BTCPAY_URL?.replace(/\/+$/, ''), key = env.BTCPAY_API_KEY, store = env.BTCPAY_STORE_ID;
  if (!base || !key || !store || !/^https:\/\//.test(base)) return null;
  const api = async (path: string, init: RequestInit = {}) => {
    const r = await f(`${base}/api/v1/stores/${encodeURIComponent(store)}${path}`, { ...init, headers: { authorization: `token ${key}`, 'content-type': 'application/json' }, signal: AbortSignal.timeout(10_000) });
    if (!r.ok) throw new FundingDown(`BTCPay answered ${r.status}`);
    return r.json() as Promise<Record<string, unknown>>;
  };
  return {
    name: 'btcpay',
    handles: (a) => /^btc-(bitcoin|lightning)$/.test(a),
    async rate(symbol) {
      if (symbol !== 'BTC') throw new FundingDown('BTCPay rates are for BTC only');
      const r = (await api('/rates?currencyPair=BTC_USD')) as unknown as Array<{ rate: string }>;
      const usd = Number(r[0]?.rate);
      if (!(usd > 0)) throw new FundingDown('BTCPay gave no rate');
      return { usd, source: 'btcpay' };
    },
    async address(holderId, assetId) {
      if (assetId === 'btc-lightning') throw new FundingDown('Lightning top-ups use an invoice per quote, not a fixed address');
      const r = await api('/payment-methods/BTC-CHAIN/wallet/address?forceGenerate=true');
      const address = String(r.address ?? '');
      if (!/^(bc1|[13])[a-zA-HJ-NP-Z0-9]{20,90}$/.test(address)) throw new FundingDown('BTCPay gave no address');
      return { address, ref: `btcpay:${String(r.keyPath ?? holderId).slice(0, 60)}` };
    },
    verifyWebhook: (h, raw) => hmacOk('sha256', env.BTCPAY_WEBHOOK_SECRET, raw, h['btcpay-sig']),
    parseWebhook(raw): DepositNotice | null {
      const e = JSON.parse(raw.toString('utf8')) as { type?: string; payment?: { destination?: string; id?: string; value?: string; status?: string }; confirmations?: number };
      if (!e.payment?.destination || !e.payment.id || !e.payment.value) return null;
      const [hash, out] = e.payment.id.split('-');   // the transaction and the output that paid us
      return { asset: 'btc-bitcoin', address: e.payment.destination, tx_hash: hash!, ...(/^\d{1,6}$/.test(out ?? '') ? { output_index: Number(out) } : {}), amount: e.payment.value,
        confirmations: e.payment.status === 'Settled' ? 99 : Number(e.confirmations ?? 0) };
    }
  };
}
