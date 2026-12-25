import type { Answer, Coin } from '@/lib/seo-grid/crypto';
import { joinWords, pct, topUp, usd, type SiteData } from '../site/figures.ts';

// "Can I top up with this coin?", answered from the open routes of the funding table and the live fee (REQ-082 improvement 15).
const SYMBOL: Readonly<Record<string, string>> = { bitcoin: 'BTC', ethereum: 'ETH', solana: 'SOL', tron: 'TRX', binancecoin: 'BNB', litecoin: 'LTC', 'the-open-network': 'TON', tether: 'USDT', 'usd-coin': 'USDC', dogecoin: 'DOGE', ripple: 'XRP', dai: 'DAI' };
/** The funding routes of a coin in the big list: matched by the coin itself, never by a symbol two coins share. */
export const routesOf = (coin: Pick<Coin, 'slug'>, d: SiteData) => { const s = SYMBOL[coin.slug]; return s ? d.assets.filter((a) => a.symbol === s) : []; };
export function coinAnswer(coin: Coin, d: SiteData | null): Answer | null {
  if (!d || !d.assets.length) return null;
  const routes = routesOf(coin, d), q = topUp('target', 100_000, d.fee_bps);
  if (routes.length) return { yes: true, head: `Yes, ${coin.name} tops up the card`, routes: routes.map((r) => r.label),
    text: `Yes. ${coin.name} tops up the PiggyBank card on ${joinWords(routes.map((r) => r.label))}. The fee is ${pct(d.fee_bps)}: for $1,000 on the card you send ${coin.symbol} worth ${usd(q.send, true)}.` };
  const take = joinWords([...new Set(d.assets.map((a) => a.symbol))], 'or');
  return { yes: false, head: `Swap ${coin.name} first`, routes: [],
    text: `Swap it first. The card tops up with ${take}. Change your ${coin.name} into one of those in your wallet or exchange, then top up. The fee is ${pct(d.fee_bps)}: for $1,000 on the card you send crypto worth ${usd(q.send, true)}.` };
}
