#!/usr/bin/env node
// Makes the demo account for the store review: a sample cardholder with a card, a top-up, payments and updates. Made-up data
// only. It works on staging or a developer's machine with the test issuer, and refuses anything else.
//   PB_STAGE=staging DATABASE_URL=... DEMO_EMAIL=review@example.test DEMO_PASSWORD=<12 or more characters> node --experimental-strip-types scripts/demo-account.mjs
// Run it again to start the account afresh with a new password. Type the email and password into the sign-in fields of
// App Store Connect and Play Console yourself: they are never written to a file here.
import postgres from 'postgres';
import { randomBytes } from 'node:crypto';
import { hashPassword } from '../../../src/lib/auth/password.ts';
import { simulatorAllowed, stageOf } from '../../../src/lib/stage.ts';

const { DATABASE_URL: url, DEMO_EMAIL: email = 'review@example.test', DEMO_PASSWORD: pw = '' } = process.env;
const stop = (m) => { console.error(m); process.exit(2); };   // nothing is saved: the work is one transaction
if (!url) stop('Set DATABASE_URL.');
if (pw.length < 12) stop('Set DEMO_PASSWORD, 12 characters or more.');
const sql = postgres(url, { max: 1, onnotice: () => {} });
const db = { query: async (q, p = []) => { const rows = await sql.unsafe(q, p); return { rows, rowCount: rows.count }; } };
try {
  const mode = (await db.query(`select value #>> '{}' as v from pb.setting where key = 'issuer_mode'`)).rows[0]?.v ?? '';
  // PB_STAGE must be given: a server that does not say what it is counts as production
  if (!process.env.PB_STAGE || !simulatorAllowed(stageOf(), mode)) stop('Refused: this is not staging with the test issuer.');
  await db.query('begin');
  const terms = (await db.query(`select value #>> '{}' as v from pb.setting where key = 'terms_version'`)).rows[0]?.v ?? '2026-11';
  // an earlier demo account keeps its ledger lines (money lines are never deleted); it only loses its address
  const old = await db.query(`update pb.cardholder set email = 'closed-' || left(id::text, 8) || '@example.test', password_hash = null, status = 'closed' where email = $1 and is_test returning id`, [email]);
  if ((await db.query('select 1 from pb.cardholder where email = $1', [email])).rowCount) stop('Refused: this address belongs to a real account.');
  const id = (await db.query(`insert into pb.cardholder (email, status, terms_accepted, is_test, password_hash, password_set_at, issuer_ref) values ($1, 'active', $2, true, $3, now(), $4) returning id`,
    [email, terms, await hashPassword(pw), `ch_demo_${randomBytes(4).toString('hex')}`])).rows[0].id;
  const card = (await db.query(`insert into pb.card (cardholder_id, issuer_card_id, kind, nickname, last4, exp_month, exp_year, status, activated_at) values ($1, $2, 'virtual', 'Main card', '4242', 12, 2030, 'active', now()) returning id`,
    [id, `card_demo_${randomBytes(4).toString('hex')}`])).rows[0].id;
  const asset = (await db.query(`select id from pb.funding_asset where symbol = 'USDT' order by id limit 1`)).rows[0]?.id;
  if (!asset) stop('No USDT top-up route on this server yet.');
  const dep = (await db.query(`insert into pb.fund_deposit (cardholder_id, asset_id, tx_hash, amount, confirmations, screening, status) values ($1, $2, $3, 500, 20, 'clear', 'detected') returning id`, [id, asset, `demo_${randomBytes(12).toString('hex')}`])).rows[0].id;
  await db.query('select app._fund_credit($1, 1)', [dep]);
  const shops = [['Corner Grocer', 5411, 'settled', 3645, 3], ['Blue Line Metro', 4111, 'settled', 325, 6], ['Lantern Books', 5942, 'pending', 2199, 1], ['Harbour Pharmacy', 5912, 'settled', 1480, 28], ['Paper Boat Coffee', 5814, 'settled', 610, 33], ['Quick Charge Kiosk', 5411, 'declined', 5200, 56]];
  for (const [name, mcc, st, cents, hours] of shops) {
    const tag = randomBytes(6).toString('hex');
    await db.query(`insert into pb.card_tx (cardholder_id, card_id, auth_id, issuer_tx_id, kind, status, amount_cents, settled_cents, merchant_name, merchant_id, mcc, country, channel, decline_code, auth_at, settled_at)
      values ($1, $2, $3, $4, 'purchase', $5, $6, $7, $8, $9, $10, 'US', 'online', $11, now() - make_interval(hours => $12), $13)`,
      [id, card, `auth_demo_${tag}`, `tx_demo_${tag}`, st, cents, st === 'settled' ? cents : null, name, `m_demo_${mcc}`, mcc, st === 'declined' ? 'limit_exceeded' : null, hours, st === 'settled' ? new Date(Date.now() - (hours - 1) * 3_600_000) : null]);
  }
  await db.query('commit');
  console.log(`Ready: ${email}. ${old.rowCount ? 'The earlier demo account was closed. ' : ''}Sign in with "Sign in with a password".`);
} catch (e) { await db.query('rollback').catch(() => {}); console.error(`Not made: ${e.message}`); process.exitCode = 1; } finally { await sql.end(); }
