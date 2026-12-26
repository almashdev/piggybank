// The colour of a coin's disc, one list for the website and the phone app. No logo of another company is used.
const HUE: Readonly<Record<string, string>> = { BTC: '#f7931a', ETH: '#8c9eff', USDT: '#3fc09a', USDC: '#5b9cf5', SOL: '#a98bff', TRX: '#ff6673', BNB: '#f3ba2f', LTC: '#b8c1d1', TON: '#4db8f0', DAI: '#f5b13d', XRP: '#c9ced8', DOGE: '#d8bb55' };
/** oklch(0.78 0.12 h) as a hex colour: the phone cannot read oklch. */
function fromHue(h: number): string {
  const a = 0.12 * Math.cos((h * Math.PI) / 180), b = 0.12 * Math.sin((h * Math.PI) / 180);
  const l = (0.78 + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (0.78 - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (0.78 - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const hex = (x: number) => { const v = Math.max(0, Math.min(1, x)); return Math.round(255 * (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)).toString(16).padStart(2, '0'); };
  return `#${hex(4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s)}${hex(-1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s)}${hex(-0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s)}`;
}
/** A coin we know has its own colour; for any other the colour is worked out from the name, and dark text on it always reads. */
export const coinColour = (symbol: string): string => { const known = HUE[symbol.toUpperCase()]; if (known) return known; let h = 0; for (const c of symbol) h = (h * 31 + c.charCodeAt(0)) % 360; return fromHue(h); };
/** The short name on the disc. */
export const coinShort = (symbol: string): string => symbol.slice(0, 4).toUpperCase();
