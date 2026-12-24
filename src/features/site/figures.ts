// The figures of the public site and the sums made from them. Pure: app.site_public() in, text and numbers out, so a page, the
// phone app, a guide and a calculator in the browser all say the same thing. No price is written in this file.
export interface Tier {
  key: string; name: string; design: string; rate: number; cap_pts: number | null; referral_bps: number; tx_cents: number; day_cents: number; month_cents: number;
  spend_90d_cents: number; price_cents: number | null; term_days: number | null; one_time: boolean; virtual_max: number; disposable: boolean; support_hours: number; perks: string; concierge_pct: number | null;
}
export interface Asset { symbol: string; network: string; label: string; min: string; confirmations: number; eta: string }
export interface Offer { id: string; title: string; summary: string; business: string; business_slug: string }
export interface SiteData {
  fee_bps: number; fx: string; lock_min: number; rate_move_bps: number; tiers: Tier[]; point_cents: number; min_redeem: number; unlock_days: number; expiry_months: number; grace_days: number;
  concierge_multiplier: number; concierge_on: boolean; offers: Offer[]; physical_usd: number; physical_first_usd: number; physical_countries: string;
  vault: { total: number; left: number; free: number[] }; dispute_days: number; pause_days: number; recovery_hours: number; case_reply_hours: number; case_decision_days: number;
  wind_down_days: number; wind_down_months: number; custody: string; referral: { active_usd: number; pay_days: number; due_days: number };
  assets: Asset[]; declines: Array<{ code: string; reason: string; fix: string }>; restricted: string[]; security_contact: string; status: number; figures_at: string | null;
}

/** 104167 to "$1,041.67"; whole dollars lose their zeros unless `exact`. */
export function usd(cents: number, exact = false): string {
  const c = Math.round(cents), whole = !exact && c % 100 === 0;
  return `${c < 0 ? '-' : ''}$${(Math.abs(c) / 100).toLocaleString('en-US', { minimumFractionDigits: whole ? 0 : 2, maximumFractionDigits: 2 })}`;
}
export const pct = (bps: number): string => `${Number((bps / 100).toFixed(2))}%`;
export const num = (n: number): string => n.toLocaleString('en-US');
export const pad3 = (n: number): string => String(n).padStart(3, '0');
const list = (xs: readonly string[], end = 'and'): string => (xs.length <= 1 ? xs.join('') : `${xs.slice(0, -1).join(', ')} ${end} ${xs[xs.length - 1]}`);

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
export const conciergePct = (d: SiteData): number | null => d.tiers.reduce<number | null>((m, t) => (t.concierge_pct === null ? m : m === null ? t.concierge_pct : Math.min(m, t.concierge_pct)), null);
/** The marked example of a concierge price: a made-up public price less the live discount. */
export const conciergeExample = (d: SiteData): { retail: number; price: number } | null => { const p = conciergePct(d); return p === null ? null : { retail: 61_200, price: Math.round(61_200 * (1 - p / 100)) }; };

export const howToGet = (t: Tier): string => {
  const spend = t.spend_90d_cents > 0 ? `Spend ${usd(t.spend_90d_cents)} in 90 days` : '';
  const pay = t.price_cents ? `${usd(t.price_cents)}${t.one_time ? ' once' : ' a year'}` : '';
  return spend && pay ? `${spend}, or pay ${pay}` : spend || (pay ? `Pay ${pay}` : 'Every account starts here');
};
export const cap = (t: Tier): string => (t.cap_pts === null ? 'No monthly cap' : `Up to ${num(t.cap_pts)} points a month`);
export const hours = (h: number): string => `${h} ${h === 1 ? 'hour' : 'hours'}`;
export const tierPrice = (t: Tier): string => (t.price_cents ? `${usd(t.price_cents)}${t.one_time ? ' once' : ' a year'}` : 'Free');
/** The rows of the tier comparison, one value per tier. */
export function tierRows(d: SiteData): Array<{ label: string; values: string[]; note?: string }> {
  const r = (label: string, f: (t: Tier) => string, note?: string) => ({ label, values: d.tiers.map(f), ...(note ? { note } : {}) });
  return [
    r('How to get it', howToGet), r('Card', (t) => t.design), r('Points per $1', (t) => num(t.rate)), r('Points a month', (t) => (t.cap_pts === null ? 'No cap' : `Up to ${num(t.cap_pts)}`)),
    r('One payment', (t) => `Up to ${usd(t.tx_cents)}`), r('A day', (t) => `Up to ${usd(t.day_cents)}`), r('A month', (t) => `Up to ${usd(t.month_cents)}`),
    r('Virtual cards', (t) => `Up to ${t.virtual_max}`), r('Single-use cards', (t) => (t.disposable ? 'Yes' : 'From Truffle').replace('Truffle', d.tiers.find((x) => x.disposable)?.name ?? 'the next tier')),
    r('First reply', (t) => `Within ${hours(t.support_hours)}`), r('Referral share', (t) => `${pct(t.referral_bps)} of friends' spending`), r('Concierge', (t) => t.perks.replace(/^Concierge /, ''))
  ];
}
/** Every price there is, for the fees page and the app. */
export function feeRows(d: SiteData): Array<{ label: string; value: string; note?: string }> {
  return [
    { label: 'Topping up', value: pct(d.fee_bps), note: 'Shown on the quote before you send. Nothing is added to the exchange rate.' },
    { label: 'Paying with the card', value: '$0' }, { label: 'Paying in another currency', value: d.fx.replace(/\.$/, '') },
    { label: 'A declined payment', value: '$0' }, { label: 'A refund', value: '$0' }, { label: 'A dispute', value: '$0', note: 'Free, whatever the outcome.' },
    { label: 'Virtual cards', value: '$0', note: `Up to ${list(d.tiers.map((t) => `${t.virtual_max} on ${t.name}`))}.` },
    { label: 'First physical card', value: d.physical_first_usd ? usd(d.physical_first_usd * 100) : '$0' }, { label: 'Replacement physical card', value: usd(d.physical_usd * 100) },
    ...d.tiers.filter((t) => t.price_cents).map((t) => ({ label: `${t.name} tier`, value: tierPrice(t), note: t.spend_90d_cents ? `Or free when you spend ${usd(t.spend_90d_cents)} in 90 days.` : undefined }))
  ];
}

const esc = (s: string) => s.replace(/\|/g, '/');
const table = (head: string[], rows: string[][]): string => [`| ${head.join(' | ')} |`, `| ${head.map(() => '---').join(' | ')} |`, ...rows.map((r) => `| ${r.map(esc).join(' | ')} |`)].join('\n');
/** The words a guide may put in braces, and what each becomes. */
export function guideTokens(d: SiteData): Record<string, string> {
  const target = topUp('target', 100_000, d.fee_bps), send = topUp('send', 100_000, d.fee_bps), ex = conciergeExample(d), cp = conciergePct(d);
  return {
    fee: pct(d.fee_bps), send_1000: usd(target.send, true), fee_1000: usd(target.fee, true), net_1000: usd(send.net, true), fee_of_1000: usd(send.fee, true),
    fx: d.fx, lock_min: num(d.lock_min), rate_move: pct(d.rate_move_bps), dispute_days: num(d.dispute_days), physical_usd: usd(d.physical_usd * 100), recovery_hours: num(d.recovery_hours), pause_days: num(d.pause_days),
    unlock_days: num(d.unlock_days), min_redeem: num(d.min_redeem), grace_days: num(d.grace_days), vault_total: num(d.vault.total), point_value: d.point_cents >= 1 ? usd(d.point_cents) : `${d.point_cents} cents`,
    concierge_pct: cp === null ? 'a clear amount' : `${cp}%`, concierge_multiplier: String(d.concierge_multiplier), example_retail: ex ? usd(ex.retail) : 'the public price', example_price: ex ? usd(ex.price) : 'lower',
    networks_table: table(['Coin', 'Network', 'Smallest top-up', 'Usual time', 'Confirmations'], d.assets.map((a) => [a.symbol, a.label, `${a.min} ${a.symbol}`, a.eta, String(a.confirmations)])),
    declines_table: table(['What you see', 'What to do'], d.declines.map((x) => [x.reason, x.fix.replace(/\{short\}/g, 'the missing amount')])),
    tiers_table: table(['', ...d.tiers.map((t) => t.name)], tierRows(d).map((r) => [r.label, ...r.values]))
  };
}
/** The text with its tokens filled. An unknown token stays as it is, and the smoke test fails on it. */
export function fillTokens(md: string, d: SiteData): string { const t = guideTokens(d); return md.replace(/\{([a-z_0-9]+)\}/g, (m, k: string) => t[k] ?? m); }
export const minutesToRead = (md: string): number => Math.max(1, Math.round(md.split(/\s+/).length / 220));
export { list as joinWords };
