// Adds what the smoke data lacks to the LOCAL sample database, and gives back the ids and sign-ins the render needs. Made-up
// names only. It refuses any database that is not on this machine.
import { execFileSync } from 'node:child_process';
import { createHash, randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
const sha = (t) => createHash('sha256').update(t).digest('hex');
export async function fixtures(s) {
  if (!/@(127\.0\.0\.1|localhost)[:/]/.test(s.db)) throw new Error('Only a local sample database.');
  const sql = (q) => execFileSync('psql', [s.db, '-v', 'ON_ERROR_STOP=1', '-Atqc', q], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
  const inv = randomBytes(32).toString('base64url'), part = randomBytes(32).toString('base64url').slice(0, 43);
  sql(`insert into app.investor (name, email) values ('Sample Investor', 'investor@example.test') on conflict do nothing;
    insert into app.investor_link (token_sha256, investor_id, expires_at) select '${sha(inv)}', id, now() + interval '30 minutes' from app.investor where email = 'investor@example.test';
    insert into pb.referral_partner (code, name, email, rate_pct, key_hash) values ('render1', 'Sample Partner', 'partner@example.test', 10, '${sha(part)}') on conflict (code) do update set key_hash = excluded.key_hash;`);
  const ben = `(select id from pb.cardholder where email = 'ben2@example.test')`;
  const txs = [['Corner Grocer', 5411, 'settled', 3645, 3, 'contactless'], ['Blue Line Metro', 4111, 'settled', 325, 5, 'contactless'], ['Lantern Books', 5942, 'pending', 2199, 1, 'online'], ['Harbour Pharmacy', 5912, 'settled', 1480, 27, 'pos'], ['Northside Cinema', 7832, 'settled', 2750, 30, 'online'],
    ['Paper Boat Coffee', 5814, 'settled', 610, 32, 'contactless'], ['Streamwell', 5968, 'settled', 1299, 54, 'online'], ['Quick Charge Kiosk', 5411, 'declined', 5200, 55, 'pos'], ['Fern and Thistle Home', 5719, 'settled', 8925, 78, 'pos'], ['Maple Street Bakery', 5462, 'settled', 1150, 80, 'contactless'], ['Streamwell', 5968, 'settled', 1299, 780, 'online'], ['Streamwell', 5968, 'settled', 1299, 1500, 'online']];
  txs.forEach(([m, mcc, st, c, h, ch], i) => sql(`insert into pb.card_tx (cardholder_id, card_id, auth_id, issuer_tx_id, kind, status, amount_cents, settled_cents, merchant_name, merchant_id, mcc, country, channel, decline_code, auth_at, settled_at)
    select ${ben}, (select id from pb.card where cardholder_id = ${ben} order by created_at limit 1), 'auth_render_${i}', 'tx_render_${i}', 'purchase', '${st}', ${c}, ${st === 'settled' ? c : 'null'}, '${m}', 'm_render_${m.replace(/\W/g, '')}', ${mcc}, 'US', '${ch}', ${st === 'declined' ? `'limit_exceeded'` : 'null'}, now() - interval '${h} hours', ${st === 'settled' ? `now() - interval '${h - 1} hours'` : 'null'} on conflict do nothing`));
  sql(`update pb.card_tx set merchant_name = 'Cedar Cafe' where merchant_name = 'SMOKE CAFE'; update pb.card_tx set merchant_name = 'Bright Electronics' where merchant_name = 'BIG SHOP';`);
  [['card_auth_ok', 'Payment at Corner Grocer', '$36.45 at Corner Grocer. You earned 36 points.', '/account/transactions'], ['fund_credited', 'Your top-up is on your card', 'It took 2 minutes and one fee. Your balance is ready to spend.', '/account/topup']].forEach(([code, t, b, l], i) => sql(`insert into pb.holder_notice (cardholder_id, code, title, body, link, dedupe) values (${ben}, '${code}', '${t}', '${b}', '${l}', 'render_${i}') on conflict do nothing`));
  // a card in the post, points to use, a payment to approve, a price from a business, so those parts of the screens show
  sql(`update pb.card_shipment set status = 'shipped', tracking = 'SAMPLE123', shipped_at = now() where card_id in (select id from pb.card where cardholder_id = ${ben} and status = 'pending_ship');
    insert into pb.points_lot (cardholder_id, source, pts, state, available_at, note) select ${ben}, 'spend', 30000, 'available', now() - interval '1 day', 'render' where not exists (select 1 from pb.points_lot where note = 'render');
    insert into pb.threeds (challenge_id, card_id, cardholder_id, amount_cents, merchant_name, expires_at) select 'render_3ds', id, ${ben}, 12950, 'Harbour Books', now() + interval '3 hours' from pb.card where cardholder_id = ${ben} and kind = 'virtual' limit 1 on conflict do nothing;
    insert into pb.concierge_request (cardholder_id, offer_id, business_id, note, status, amount, price, token, network, address, pay_amount, quoted_at, expires_at, category, date_from, date_to, budget_usd)
      select ${ben}, id, business_id, 'Two people, near the station', 'quoted', 120, 120, 'USDT', 'trc20', 'TSampleAddressForTheRenderOnly0000', 120.004321, now(), now() + interval '20 hours', 'stay', current_date + 20, current_date + 22, 500 from pb.offer where not exists (select 1 from pb.concierge_request where note = 'Two people, near the station' and cardholder_id = ${ben}) limit 1;`);
  const post = async (path, body, token) => (await fetch(`${s.base}/api/m/v1${path}`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-pb-build': '1', 'cf-connecting-ip': '192.0.2.78', ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) })).json();
  const use = await post('/investor/use-link', { link: `https://piggybank.cards/investor/in/${inv}` });
  if (!use.ok) throw new Error(`investor sign-in: ${JSON.stringify(use)}`);
  const signIn = async (email) => {   // the app's own road: a one-time link, then the exchange
    const t = randomBytes(32).toString('base64url');
    sql(`insert into pb.cardholder_login (cardholder_id, token_hash, expires_at) select id, '${sha(t)}', now() + interval '20 minutes' from pb.cardholder where email = '${email}'`);
    const r = await post('/auth/exchange', { token: t }); if (!r.ok) throw new Error(`sign-in: ${JSON.stringify(r)}`); return r.data.token;
  };
  const card = await signIn('ben2@example.test'), biz = await signIn('biz@example.test');
  const act = (op, p) => post('/account/act', { op, p }, card);
  await act('pin_set', { new_pin: '284917' });
  const made = await act('card_new', { kind: 'virtual', nickname: 'Subscriptions', lock: true, monthly_usd: '40' });
  if (made.ok) sql(`update pb.card set status = 'active', last4 = '4417', lock_merchant_id = 'm_render_Streamwell', lock_merchant_name = 'Streamwell' where cardholder_id = ${ben} and nickname = 'Subscriptions' and status <> 'terminated'`);
  if (sql(`select count(*) from pb.support_photo where cardholder_id = ${ben}`) === '0') await post('/account/support/photo', { data: readFileSync(new URL('../../assets/icon.png', import.meta.url)).toString('base64'), body: 'This is the page I see.' }, card);
  if (sql(`select count(*) from app.bug_report where happened like 'The filter%'`) === '0') {   // a bug report with a picture, sent as the app sends it
    const team = async (fields, key) => { const fd = new FormData(); for (const [k, v] of Object.entries(fields)) fd.set(k, v); const r = await (await fetch(`${s.base}/api/m/v1/staff/bug-report`, { method: 'POST', body: fd, headers: { 'x-pb-build': '1', 'cf-connecting-ip': '192.0.2.79', 'idempotency-key': key, authorization: `Bearer ${s.staff.pb_staff_dev}` } })).json(); if (!r.ok) throw new Error(`bug report: ${JSON.stringify(r)}`); return r.data; };
    const group = randomUUID(), { shot } = await team({ group, shot: new Blob([readFileSync(new URL('../../assets/icon.png', import.meta.url))], { type: 'image/png' }) }, randomUUID());
    await team({ report: JSON.stringify({ happened: 'The filter on Leads does not stay after I open a lead.', severity: 'annoying', page: '/staff/leads', portal: 'staff', group, stored: [shot] }) }, randomUUID());
  }
  const one = (q) => sql(q).split('\n')[0] || null;
  const id = {
    tx: one(`select id from pb.card_tx where cardholder_id = ${ben} and merchant_name = 'Corner Grocer'`), txBad: one(`select id from pb.card_tx where cardholder_id = ${ben} and status = 'declined' limit 1`), card: one(`select id from pb.card where cardholder_id = ${ben} and kind = 'virtual' and status = 'active' limit 1`) ?? one(`select id from pb.card where cardholder_id = ${ben} limit 1`),
    invoice: one(`select id from pb.invoice where cardholder_id = (select id from pb.cardholder where email = 'amy@example.test') limit 1`), update: one(`select id from pb.holder_notice where cardholder_id = ${ben} order by created_at desc limit 1`), holder: one(`select ${ben}`), lead: one(`select id from pb.lead order by created_at desc limit 1`), chat: one(`select id from pb.chat order by created_at desc limit 1`), mail: one(`select id from pb.mail_thread where status <> 'aside' order by created_at desc limit 1`), tg: one(`select chat_id from pb.tg_chat limit 1`), bug: one(`select id from app.bug_report order by number desc limit 1`), job: one(`select slug from pb.job_posting limit 1`)
  };
  const lessons = await (await fetch(`${s.base}/api/m/v1/staff/learn/home`, { headers: { 'x-pb-build': '1', authorization: `Bearer ${s.staff.pb_staff_dev}` } })).json();
  return { card, biz, amy: await signIn('amy@example.test'), investor: use.data.token, partner: { code: 'render1', secret: part }, id, lesson: JSON.stringify(lessons).match(/"slug":"([a-z0-9-]+)"/)?.[1] ?? null, sql };
}
