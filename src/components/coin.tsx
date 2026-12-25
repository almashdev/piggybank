/** A coin or network as a coloured disc with its short name: drawn here, so no logo of another company is used. The colour is worked out
 *  from the name, and text on it always reads. */
const HUE: Readonly<Record<string, string>> = { BTC: '#f7931a', ETH: '#8c9eff', USDT: '#3fc09a', USDC: '#5b9cf5', SOL: '#a98bff', TRX: '#ff6673', BNB: '#f3ba2f', LTC: '#b8c1d1', TON: '#4db8f0', DAI: '#f5b13d', XRP: '#c9ced8', DOGE: '#d8bb55' };
const hue = (s: string) => { let h = 0; for (const c of s) h = (h * 31 + c.charCodeAt(0)) % 360; return `oklch(0.78 0.12 ${h})`; };
export const CoinDot = ({ symbol }: { symbol: string }) => <span className="cdot" aria-hidden="true" style={{ background: HUE[symbol.toUpperCase()] ?? hue(symbol) }}>{symbol.slice(0, 4).toUpperCase()}</span>;
