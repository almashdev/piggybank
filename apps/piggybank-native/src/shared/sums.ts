// The sums of the public site that the phone app works out too: the top-up fee, the points of a month and a referrer's share. One copy:
// src/features/site/figures.ts passes them on to the website. It lives here because a build of the app sees only this folder. No imports.
export interface Tier {
  key: string; name: string; design: string; rate: number; cap_pts: number | null; referral_bps: number; tx_cents: number; day_cents: number; month_cents: number;
  spend_90d_cents: number; price_cents: number | null; term_days: number | null; one_time: boolean; virtual_max: number; disposable: boolean; support_hours: number; perks: string; concierge_pct: number | null;
}
export interface Asset { symbol: string; network: string; label: string; min: string; confirmations: number; eta: string }

/** 104167 to "$1,041.67"; whole dollars lose their zeros unless `exact`. */
export function usd(cents: number, exact = false): string {
  const c = Math.round(cents), whole = !exact && c % 100 === 0;
  return `${c < 0 ? '-' : ''}$${(Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}
export const pct = (bps: number): string => `${Number((bps / 100).toFixed(2))}%`;
export const num = (n: number): string => n.toLocaleString('en-US');
/** What a person typed as money or coins, with a point: "1,000" is 1000, "10,50" is 10.50 and "0,005" or ",005" is 0.005, as a phone's own
 *  keyboard writes it. */
export const pointed = (s: string): string => s.replace(/[$\s]/g, '').replace(/^(-?)0?,/, (_, minus: string) => `${minus}0.`).replace(/,(?=\d{3}(?:\D|$))/g, '').replace(',', '.');
/** The same as a number. NaN when it is none. */
export const typed = (s: string): number => { const t = pointed(s); return t ? Number(t) : NaN; };
export const pad3 = (n: number): string => String(n).padStart(3, '0');

export interface Quote { send: number; fee: number; net: number }
/** The same sum as the database's quote (app._fund_math), in cents: 'target' is the amount wanted on the card, 'send' the amount sent. */
export function topUp(mode: 'target' | 'send', cents: number, bps: number): Quote {
  if (mode === 'target') { const send = Math.ceil((cents * 10_000) / (10_000 - bps)); return { send, fee: send - cents, net: cents }; }
  const fee = Math.round((cents * bps) / 10_000); return { send: cents, fee, net: cents - fee };
}
export interface Rewards { points: number; capped: boolean; value: number; fee: number }
/** A month of card spending: the points a tier gives, their value on the card in cents, and what topping that amount up costs. */
export function rewards(spendCents: number, t: Pick<Tier, 'rate' | 'cap_pts'>, pointCents: number, feeBps: number): Rewards {
  const raw = Math.floor((spendCents / 100) * t.rate), points = t.cap_pts === null ? raw : Math.min(raw, t.cap_pts);
  return { points, capped: points < raw, value: Math.round(points * pointCents), fee: topUp('target', spendCents, feeBps).fee };
}
/** What a referrer gets, in cents, for friends who each spend this much. */
export const referralEarns = (friends: number, spendCents: number, bps: number): number => Math.floor((friends * spendCents * bps) / 10_000);
