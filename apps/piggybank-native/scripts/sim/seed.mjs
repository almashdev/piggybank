#!/usr/bin/env node
// The made-up people of the pictures (look.mjs), added to a sample server that tests/lint/smoke.mjs holds up (PB_SMOKE_HOLD):
//   node --experimental-strip-types --no-warnings scripts/sim/seed.mjs --sessions <hold file> --out people.json
// Every person signs in through the app's own roads: a cardholder and an investor with a one-time link, the team with a
// password and an authenticator code. people.json holds their sessions on this throwaway server, and the pages to look at.
import { randomBytes } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { codeAt } from '@almash/kit/src/auth/totp.ts';
import { hashPassword } from '../../../../src/lib/auth/password.ts';
import { fixtures } from '../render/fixtures.mjs';

const arg = (n) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? null : process.argv[i + 1]; };
const S = JSON.parse(readFileSync(arg('sessions'), 'utf8')), F = await fixtures(S), { sql, id } = F;
const post = async (path, body, token) => { const r = await (await fetch(`${S.base}/api/m/v1${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-pb-build': '1', 'cf-connecting-ip': '192.0.2.79', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })).json(); if (!r.ok) throw new Error(`${path}: ${r.error}`); return r.data; };

const password = `look-${randomBytes(9).toString('hex')}`, team = {};
for (const [role, name, as] of [['super_admin', 'Sasha Owner'], ['admin', 'Ada Admin'], ['support', 'Sol Support'], ['growth', 'Gia Growth'], ['support', 'Nia New', 'starter']]) {
  const email = `${(as ?? role).replace('_', '-')}@example.test`;
  sql(`insert into pb.staff (email, name, role, password_hash, status, password_set_at) values ('${email}', '${name}', '${role}', '${await hashPassword(password)}', 'active', now())`);
  const { token } = await post('/staff/sign-in', { email, password }), { secret } = await post('/staff/enrol/start', {}, token);
  const { codes } = await post('/staff/enrol/confirm', { code: codeAt(secret) }, token);
  const me = await (await fetch(`${S.base}/api/m/v1/staff/me`, { headers: { 'x-pb-build': '1', authorization: `Bearer ${token}` } })).json();
  team[as ?? role] = { email, codes, store: { 'piggybank.staff': token, 'piggybank.staff.me': JSON.stringify(me.data) } };
}
// the agreement is signed, so the pages open; the starter still has to sign it
sql(`insert into pb.staff_agreement (staff_id, version, engagement, typed_name) select id, app._setting_text('staff_agreement_version'), engagement, name from pb.staff where email <> 'starter@example.test' on conflict do nothing`);

const CARD = ['Card', 'Payments', 'Concierge', 'Updates', 'More'], EXPLORE = ['Home', 'Crypto', 'Learn', 'More'], TEAM = ['Today', 'Inbox', 'Chat', 'Leads', 'More'], INVESTOR = ['Home', 'Documents', 'Updates'];
const desk = [`staff/cardholders/${id.holder}`, `staff/leads/${id.lead}`, `staff/inbox?open=telegram:${id.tg}`, 'staff/cases', 'staff/visitors', 'staff/todos', 'staff/academy', 'staff/guide'], office = ['admin/cards', 'admin/money', 'admin/kpis', 'admin/staff', 'admin/settings', 'admin/seo', 'admin/investors', 'admin/health', 'admin/accounting', 'admin/audit'];
const no = { 'piggybank.consent': 'no' }, card = (t) => ({ ...no, 'piggybank.token': t });
// tabs: pressed with a finger. portal: the other portal this person changes to, with its link and its tabs. pages: opened by link.
const people = {
  visitor: { store: {}, tabs: EXPLORE, pages: ['how-it-works', 'fees', 'tiers', 'crypto/bitcoin', 'spend/usdt/bep20', 'compare', 'faq', 'search', 'contact', 'careers', 'status', 'legal/privacy'] },
  partner: { store: no, tabs: [], first: `partners/${F.partner.code}/${F.partner.secret}`, pages: [`partners/${F.partner.code}/${F.partner.secret}`] },
  cardholder: { store: card(F.card), tabs: CARD, portal: { from: 'My card', to: 'Explore', link: '', tabs: EXPLORE }, pages: ['account/topup', 'account/cards', `account/cards/${id.card}/reveal`, `account/transactions/${id.tx}`, 'account/rewards', 'account/spending', 'account/subscriptions', 'account/tier', 'account/referral', 'account/security', 'account/cases', 'account/email', 'account/support'] },
  business: { store: card(F.biz), tabs: CARD, pages: ['account/business'] },
  investor: { store: { ...no, 'piggybank.investor': F.investor }, first: 'investor', tabs: INVESTOR, pages: ['investor/read/business-plan', 'investor/read/pitch-deck', 'investor/read/forecast'] },
  owner: { store: { ...no, ...team.super_admin.store }, tabs: TEAM, portal: { from: 'Team', to: 'Admin', link: 'admin', tabs: ['Overview', 'Cards', 'Social', 'Settings'] }, pages: [...desk, ...office] },
  admin: { store: { ...no, ...team.admin.store }, tabs: TEAM, portal: { from: 'Team', to: 'Admin', link: 'admin', tabs: ['Overview', 'Cards', 'Social', 'Settings'] }, pages: ['admin/cards', 'admin/money', 'admin/kpis', 'admin/settings', 'admin/seo'] },
  support: { store: { ...no, ...team.support.store }, tabs: TEAM, pages: desk },
  growth: { store: { ...no, ...team.growth.store }, tabs: ['Social', 'Visitors', 'Agents', 'More'], pages: ['staff/academy', 'staff/guide', 'staff/notifications'] },
  starter: { store: { ...no, ...team.starter.store }, tabs: [], pages: ['staff/agreement'] }
};
writeFileSync(arg('out'), JSON.stringify({ settings: S.settings, people, hand: { cardholder: 'ben2@example.test', team: { email: team.support.email, password, codes: team.support.codes } } }, null, 1));
console.log(`${Object.keys(people).length} people: ${Object.keys(people).join(', ')}`);
