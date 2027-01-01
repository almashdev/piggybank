#!/usr/bin/env node
// The demo stack beside a Simulator: the real site on a copy of the sample database, and a small server that says who is signed in.
//   node scripts/sim/stack.mjs --site <standalone folder> --dump site.sql --people people.json --pg postgresql://postgres@127.0.0.1:5433
// It needs Node and the PostgreSQL programs only. Everything in it is made up, and it listens on this machine alone.
//   GET /people                 who there is, and what to look at
//   GET /person[?who=admin]     chooses the person (or says who it is), with what the app keeps in its Keychain
//   GET /hand                   what a tester types: a fresh sign-in link of the cardholder, and a team member's words and code
//   GET /topup                  a top-up of the cardholder that is confirming now, for the card on the Lock Screen
//   GET /signal?on=0|1          the site goes away, as for a phone without a signal, or comes back
//   GET /stored                 how many photos of the cardholder the site has kept
//   GET /errors                 what the app reported as broken, and what the server logged
import { execFileSync, spawn } from 'node:child_process';
import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const arg = (n, d) => { const i = process.argv.indexOf(`--${n}`); return i < 0 ? d : process.argv[i + 1]; };
const site = resolve(arg('site')), pg = arg('pg').replace(/\/+$/, ''), DB = arg('db', 'pb_look'), PORT = arg('port', '3131'), PEOPLE = Number(arg('people-port', '3133'));
if (!/@(127\.0\.0\.1|localhost)[:/]/.test(`${pg}/`)) { console.error('Only a database of this machine.'); process.exit(2); }
const { settings, people, hand } = JSON.parse(readFileSync(arg('people'), 'utf8'));
const psql = (db, ...a) => execFileSync('psql', ['-X', '-q', '-At', '-v', 'ON_ERROR_STOP=1', `${pg}/${db}`, ...a], { encoding: 'utf8', maxBuffer: 64e6, stdio: ['ignore', 'pipe', 'inherit'] }).trim();
const sql = (q) => psql(DB, '-c', q);

// the roles and the database as infra/pg/create-db.sql.tmpl makes them; the sort order is the plain one, which every system has
psql('postgres', '-c', `do $$ declare r text; begin
  foreach r in array array['anon', 'authenticated', 'service_role', 'pb_owner'] loop if not exists (select 1 from pg_roles where rolname = r) then execute format('create role %I nologin', r); end if; end loop;
  if not exists (select 1 from pg_roles where rolname = 'pb_server') then create role pb_server login in role service_role; end if;
  if not exists (select 1 from pg_roles where rolname = 'pb_migrator') then create role pb_migrator login noinherit in role pb_owner; end if;
  if not exists (select 1 from pg_roles where rolname = 'pb_backup') then create role pb_backup login bypassrls; end if; end $$`);
psql('postgres', '-c', `drop database if exists ${DB}`); psql('postgres', '-c', `create database ${DB} owner pb_owner template template0 encoding 'UTF8' lc_collate 'C' lc_ctype 'C'`);
psql('postgres', '-c', `alter database ${DB} set timezone to 'UTC'`); psql('postgres', '-c', `alter database ${DB} set search_path = "$user", public, extensions`);
psql(DB, '-f', resolve(arg('dump')));
sql(`update pb.setting set value = 'true' where key = 'chat_ai_on'`);   // the chat answers by itself, as it does once an Admin switched it on

const web = `http://127.0.0.1:${PORT}`;
let server, away = false;
const up = () => { server = spawn(process.execPath, ['server.js'], { cwd: site, stdio: 'inherit', env: { ...process.env, ...settings, PORT, HOSTNAME: '127.0.0.1', APP_URL: web, DATABASE_URL: `${pg.replace(/\/\/[^@]*@/, '//pb_server@')}/${DB}`, PB_FAKE_TELEGRAM_LOG: join(tmpdir(), `pb-look-telegram-${process.pid}.jsonl`) } }); server.on('exit', (code) => { if (away) return; console.error(`the site stopped (${code})`); process.exit(1); }); };
const ready = async () => { for (let i = 0; ; i++) { if (await fetch(`${web}/healthz`).then((r) => r.ok, () => false)) return; if (i > 120) { console.error('the site did not start'); process.exit(1); } await new Promise((r) => setTimeout(r, 500)); } };
const stop = () => { try { server.kill(); } catch { /* gone */ } };
process.on('exit', stop); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(0));
up(); await ready();
const since = sql('select now()');

let now = 'visitor', times = 0;
const answer = {
  '/people': () => Object.fromEntries(Object.entries(people).map(([k, { store: _s, ...p }]) => [k, p])),
  '/person': (q) => {
    const who = q.get('who');
    if (who) { if (!people[who]) return null; now = who; times++; }
    // a team session ends after 30 quiet minutes or 12 hours: the people of the pictures stay signed in while the others are looked at
    if (who) sql(`update pb.session set last_seen_at = now(), expires_at = now() + interval '12 hours' where revoked_at is null; delete from app.rate_limit_hits`);
    return { who: `${now} ${times}`, store: people[now].store };
  },
  '/hand': () => {
    const t = randomBytes(32).toString('base64url');
    sql(`insert into pb.cardholder_login (cardholder_id, token_hash, expires_at) select id, '${createHash('sha256').update(t).digest('hex')}', now() + interval '20 minutes' from pb.cardholder where email = '${hand.cardholder}'`);
    return { link: `account/verify?t=${t}`, team: { email: hand.team.email, password: hand.team.password, code: hand.team.codes.shift() } };
  },
  '/topup': () => ({ ok: sql(`insert into pb.fund_deposit (cardholder_id, asset_id, tx_hash, amount, confirmations, status) select id, 'usdt-trc20', 'look${randomBytes(12).toString('hex')}', 100, 8, 'confirming' from pb.cardholder where email = '${hand.cardholder}' returning 1`) }),
  '/signal': async (q) => {
    if (q.get('on') === '0' && !away) { away = true; const gone = new Promise((r) => server.once('exit', r)); server.kill(); await gone; }
    else if (q.get('on') === '1' && away) { away = false; up(); await ready(); }
    return { on: !away };
  },
  '/stored': () => ({ photos: Number(sql(`select count(*) from pb.support_photo p join pb.cardholder c on c.id = p.cardholder_id where c.email = '${hand.cardholder}'`)) }),
  '/errors': () => JSON.parse(sql(`select coalesce(jsonb_agg(jsonb_build_object('kind', kind, 'path', path, 'message', message)), '[]') from pb.site_error where at >= '${since}'`))
};
createServer(async (req, res) => {
  const u = new URL(req.url, web); let out = null;
  try { out = (await answer[u.pathname]?.(u.searchParams)) ?? null; } catch (e) { res.writeHead(500).end(String(e.message)); return; }
  res.writeHead(out ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(out));
}).listen(PEOPLE, '127.0.0.1', () => console.log(`ready: the site on ${web}, the people on http://127.0.0.1:${PEOPLE}`));
