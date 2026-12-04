// OxaPay, the fallback gateway for coins and stablecoins (a static address per person and asset). Needs
// OXAPAY_MERCHANT_KEY; its callbacks are signed with HMAC-SHA512 of the raw body by the same key (header hmac).
import type { DepositNotice, Env, Fetch, FundingProvider } from './index.ts';
import { FundingDown, isBitcoin, symbolOf } from './index.ts';
import { hmacOk } from './hmac.ts';

const NETWORK: Record<string, string> = { trc20: 'TRC20', erc20: 'ERC20', bep20: 'BEP20', solana: 'Solana', ton: 'TON', tron: 'TRC20', ethereum: 'ERC20', litecoin: 'Litecoin', dogecoin: 'Dogecoin', base: 'Base', xrp: 'Ripple' };
export function oxapay(env: Env, f: Fetch): FundingProvider | null {
  const key = env.OXAPAY_MERCHANT_KEY, base = (env.OXAPAY_URL ?? 'https://api.oxapay.com').replace(/\/+$/, '');
  if (!key) return null;
  const post = async (path: string, body: Record<string, unknown>) => {
    const r = await f(`${base}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ merchant: key, ...body }), signal: AbortSignal.timeout(10_000) });
    const j = (await r.json().catch(() => ({}))) as Record<string, unknown>;
    if (!r.ok || Number(j.result) !== 100) throw new FundingDown(`OxaPay answered ${r.status}`);
    return j;
  };
  return {
    name: 'oxapay',
    handles: (a) => !isBitcoin(a) && !!NETWORK[a.split('-')[1] ?? ''],
    async rate(symbol) {
      const r = await f(`${base}/api/prices`, { signal: AbortSignal.timeout(10_000) });
      const j = (await r.json().catch(() => ({}))) as Record<string, number>;
      const usd = Number(j[symbol]);
      if (!r.ok || !(usd > 0)) throw new FundingDown('OxaPay gave no rate');
      return { usd, source: 'oxapay' };
    },
    async address(holderId, assetId) {
      const j = await post('/merchants/request/staticaddress', { currency: symbolOf(assetId), network: NETWORK[assetId.split('-')[1] ?? ''], orderId: `${holderId}:${assetId}`, description: 'PiggyBank card top-up' });
      const address = String(j.address ?? '');
      if (address.length < 20) throw new FundingDown('OxaPay gave no address');
      return { address, ref: `oxapay:${String(j.trackId ?? '')}`.slice(0, 80) };
    },
    verifyWebhook: (h, raw) => hmacOk('sha512', key, raw, h.hmac),
    parseWebhook(raw): DepositNotice | null {
      const e = JSON.parse(raw.toString('utf8')) as { address?: string; currency?: string; network?: string; amount?: string | number; txID?: string; status?: string; senderAddress?: string };
      const net = Object.entries(NETWORK).find(([, v]) => v === e.network)?.[0];
      if (!e.address || !e.currency || !net || !e.txID || !(Number(e.amount) > 0)) return null;
      return { asset: `${e.currency.toLowerCase()}-${net}`, address: e.address, tx_hash: e.txID, amount: String(e.amount), confirmations: String(e.status).toLowerCase() === 'paid' ? 99 : 0, ...(e.senderAddress ? { from: e.senderAddress } : {}) };
    }
  };
}
