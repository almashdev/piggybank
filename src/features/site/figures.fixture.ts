// Test data: the seeded tiers and settings, for the unit tests of the figures, the questions and the guides.
import type { SiteData, Tier } from './figures.ts';
const tier = (o: Partial<Tier>): Tier => ({ key: 'piglet', name: 'Piglet', design: 'Pink', rate: 1, cap_pts: 5000, referral_bps: 25, tx_cents: 250_000, day_cents: 250_000, month_cents: 1_000_000, spend_90d_cents: 0, price_cents: null, term_days: null, one_time: false, virtual_max: 3, disposable: false, support_hours: 24, perks: 'Concierge 25% off', concierge_pct: 25, ...o });
export const DATA: SiteData = {
  fee_bps: 400, fx: 'No FX fees.', lock_min: 15, rate_move_bps: 200, tiers: [tier({}), tier({ key: 'truffle', name: 'Truffle', rate: 2, cap_pts: 20_000, disposable: true, spend_90d_cents: 500_000, price_cents: 9900 }), tier({ key: 'vault', name: 'Vault', rate: 4, cap_pts: null, disposable: true, spend_90d_cents: 2_500_000, price_cents: 79_900, one_time: true })],
  point_cents: 0.5, min_redeem: 2000, unlock_days: 7, expiry_months: 12, grace_days: 30, concierge_multiplier: 1.25, concierge_on: true, offers: [], physical_usd: 15, physical_first_usd: 0, physical_countries: 'US,CA',
  vault: { total: 100, left: 98, free: [1, 2] }, dispute_days: 120, pause_days: 90, recovery_hours: 48, case_reply_hours: 24, case_decision_days: 5, wind_down_days: 60, wind_down_months: 12, custody: 'Card balances are held in the issuer program account.', referral: { active_usd: 100, pay_days: 7, due_days: 14 },
  assets: [{ symbol: 'USDT', network: 'trc20', label: 'TRON (TRC20)', min: '10', confirmations: 20, eta: 'about 2 minutes' }], declines: [{ code: 'x', reason: 'Not enough.', fix: 'Top up at least {short} and try again.' }], restricted: ['cuba'], security_contact: '', status: 0, figures_at: null
};
