import { test } from 'node:test';
import assert from 'node:assert/strict';
import { LEGAL, RULES, type LegalDoc } from './legal.ts';
import { actionsText, attestRows, changeText, incidentText, slaText, statusLead, uptimeWords, type StatusData, type TransparencyData } from './status.ts';

const T = { version: '2026-12', notice_days: 60, point_cents: 0.5, expiry_months: 12, unlock_days: 7, min_redeem: 2000, undo_min: 10, daily_review: 10000, concierge_x: 1.25, merch_x: 1, referral_pay_days: 7, referral_due_days: 14, referral_active_usd: 100,
  fee_bps: 400, fx: 'No FX fees.', physical_usd: 15, physical_first_usd: 0, dispute_days: 120, case_reply_hours: 24, case_decision_bdays: 5, quote_min: 15, rate_move_pct: 2, pause_max_days: 90, recovery_hold_hours: 48, grace_days: 30, wind_down_days: 60,
  wind_down_months: 12, delete_hold_days: 30, address_days: 90, custody: 'Balances are held in the program account.', security_contact: 'security@example.test', networks: ['Bitcoin'], no_points: ['Gambling (categories 7800, 7801)'],
  tiers: [{ name: 'Piglet', rate: 1, cap: 5000, price_cents: null, one_time: false, term_days: null, spend_cents: 0, support_hours: 24, referral_bps: 25, tx_cents: 250000, day_cents: 250000, month_cents: 1000000 },
    { name: 'Vault', rate: 4, cap: null, price_cents: 79900, one_time: true, term_days: 365, spend_cents: 2500000, support_hours: 2, referral_bps: 60, tx_cents: 2500000, day_cents: 2500000, month_cents: 15000000 }],
  changes: [{ at: '2027-02-20T05:00:00Z', what: 'Value of a point', old: '0.5 cents', new: '0.4 cents', coming: true }] };
const words = (d: LegalDoc) => JSON.stringify(d);
const KNOWN = new Set([...Object.keys(RULES), ...Object.keys(LEGAL).map((k) => `/legal/${k}`), '/transparency', '/status', '/contact', '/account/cases', '/account/delete', '/account/rewards']);

test('every legal page reads clean: no gap, no long dash, no other name, and each link leads to a page', () => {
  const all = [...Object.entries(LEGAL).map(([k, d]) => [k, d] as const), ...Object.entries(RULES).map(([k, r]) => [k, r.doc(T)] as const)];
  for (const [k, d] of all) {
    const s = words(d);
    assert.doesNotMatch(s, /undefined|NaN|\bnull\b|\u2013|\u2014/, k);
    assert.doesNotMatch(s, /anonymous|lawyer|draft/i, k);
    for (const m of s.matchAll(/\]\((\/[^)]*)\)/g)) assert.ok(KNOWN.has(m[1]!), `${k} links to ${m[1]}`);
    if (d.cta) assert.ok(KNOWN.has(d.cta.path));
  }
  for (const [p, r] of Object.entries(RULES)) { assert.ok(r.title.length >= 20 && r.title.length <= 60, p); assert.ok(r.description.length >= 70 && r.description.length <= 160, p); }
});
test('the points terms do the sums from the settings', () => {
  const s = words(RULES['/rewards-terms']!.doc(T));
  assert.match(s, /One point is worth \$0\.005 as card balance: 200 points are \$1\./);
  assert.match(s, /2,000 points = \$10/); assert.match(s, /2,000 points = \$12\.50/); assert.match(s, /starts 60 days after/);
  assert.match(s, /February 20, 2027: Value of a point, from 0\.5 cents to 0\.4 cents \(coming\)/);
  assert.match(words(RULES['/rewards-terms']!.doc({ ...T, point_cents: 0.4 })), /\$0\.004 as card balance: 250 points are \$1/);
});
test('the privacy notice covers card activity, wallets, addresses, referral checks and each outside party by role', () => {
  const s = words(LEGAL.privacy!);
  for (const w of [/Card activity/, /Wallet signals/, /shipping address/, /referral earnings/, /card issuer/, /screening provider/, /funding processor/, /identity documents/, /AI services run by Cloudflare and Anthropic/, /code your phone gives for sending them/, /sends us the error message/]) assert.match(s, w);
});
test('the status page never calls an unchecked part working', () => {
  const c = (status: string) => ({ key: 'a', name: 'A', status, note: null, checked_at: null, uptime_90d: null, days: [] });
  const s = (overall: number, ...st: string[]): StatusData => ({ at: null, overall, channel: null, components: st.map(c), incidents: [] });
  assert.match(statusLead(s(0, 'unknown', 'unknown')), /have not run/); assert.match(statusLead(s(0, 'operational', 'unknown')), /we could check/); assert.equal(statusLead(s(0, 'operational')), 'Everything is working.'); assert.match(statusLead(s(2, 'major_outage')), /down/);
  assert.equal(uptimeWords('unknown', 100, 1), 'Before the checks stopped: 100% over 1 day measured'); assert.equal(uptimeWords('operational', 99.9, 90), '99.9% over 90 days');
});
test('the transparency lines read as sentences and an uncovered statement says so', () => {
  const t = { month: '2026-11', actions: { cases: 1, by_reason: { unusual_activity: 1 }, median_hours: 5, returned_pct: null }, disputes: { opened: 0, won: 0, lost: 0 } } as unknown as TransparencyData;
  assert.match(actionsText(t), /^November 2026: 1 account restricted \(unusual activity: 1\)\. Half of the decisions came within 5 hours\. Disputes: 0 opened/);
  assert.equal(slaText({ tier: 'Vault', target_hours: 2, on_time_pct: null }), 'Vault: first answer promised within 2 hours, no cases yet');
  const a = { month: '2026-11-01', balances_cents: 10000, points_cents: 500, held_cents: 10499, by: 'Finance', note: null, file: false, sha256: null, published_at: '2026-12-02T12:00:00Z' };
  assert.match(attestRows(a)[3]!.note!, /Does not cover/); assert.match(attestRows({ ...a, held_cents: 10500 })[3]!.note!, /^Covers/);
  assert.match(incidentText({ title: 'Top-ups slow', component: 'Top-ups', impact: 'minor', started_at: '2026-12-01T12:00:00Z', resolved_at: null, minutes: 30 }), /Still open/);
  assert.equal(changeText({ what: 'Fee', old: '4%', new: '3%', coming: false }), 'Fee, from 4% to 3%');
});
