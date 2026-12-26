import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { sanitizeCard } from '../integrations/issuer/index.ts';

// The code half of the November 2026 security audit (docs/security/audit-2026-11.md); the database half is
// db/tests/25_security_audit.sql.
const ROOT = new URL('../../', import.meta.url).pathname;
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
function walk(dir: string, out: string[] = []): string[] {
  for (const f of readdirSync(join(ROOT, dir))) {
    const p = join(dir, f);
    if (statSync(join(ROOT, p)).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(f) && !f.endsWith('.test.ts')) out.push(p);
  }
  return out;
}
const SRC = walk('src');

test('finding 1: the payment watcher matches transfers by route and amount, never per quote', () => {
  const jobs = read('src/server/jobs.ts');
  assert.match(jobs, /'pay_routes'/);
  assert.match(jobs, /'pay_match'/);
  assert.doesNotMatch(jobs, /'pay_seen'|'pay_watch'/);
});

test('finding 2: every form that formGuard checks draws the bot check', () => {
  const guarded = ['requestLinkAction', 'recoverAction', 'passwordSignInAction', 'leadAction', 'applyAction', 'playAction'];
  for (const name of guarded) {
    const users = SRC.filter((f) => f.endsWith('.tsx') && read(f).includes(`action={${name}}`));
    assert.ok(users.length > 0, `${name} is drawn somewhere`);
    for (const f of users) {
      const s = read(f), forms = s.split(`action={${name}}`).slice(1);
      for (const rest of forms) assert.match(rest.split('</ActionForm>')[0]!, /<Guard \/>/, `${f}: the ${name} form has no <Guard />`);
    }
  }
});

test('finding 3: a new account is tied to a referral partner only after the sign-in link was opened', () => {
  assert.doesNotMatch(read('src/server/actions/account.ts'), /refAttach\('account'/);
  assert.doesNotMatch(read('src/server/mobile.ts'), /refAttach\('account'/);
  const verify = read('src/server/actions/sign-in-links.ts');
  assert.ok(verify.indexOf("refAttach('account'") > verify.indexOf('ch_login_finish'));
});

test('checklist 11: the client address is only CF-Connecting-IP, which Caddy writes', () => {
  for (const f of SRC) assert.doesNotMatch(read(f).toLowerCase(), /x-forwarded-for|x-real-ip/, f);
  const caddy = read('infra/caddy/Caddyfile');
  assert.match(caddy, /client_ip_headers CF-Connecting-IP\n/);
  assert.match(caddy, /header_up CF-Connecting-IP \{client_ip\}/);
});

test('checklist 10: Caddy writes X-Forwarded-Host itself, so redirects never use a host a caller sent', () => {
  assert.match(read('infra/caddy/Caddyfile'), /header_up X-Forwarded-Host \{host\}/);
});

test('public keys are read at run time: no NEXT_PUBLIC_ value in the code', () => {
  for (const f of SRC) assert.doesNotMatch(read(f), /process\.env\.NEXT_PUBLIC_/, f);
});

test('the SES webhook refuses a notice older than an hour', () => {
  const s = read('src/app/api/webhooks/ses/route.ts');
  assert.match(s, /MAX_AGE_MS = 3600_000/);
  assert.ok(s.indexOf('MAX_AGE_MS)') < s.indexOf('email_suppress'));
});

test('card data: a number in the 4-6-5 layout or with dashes is hidden wherever it appears', () => {
  const c = sanitizeCard({ id: 'r1', last4: '0005', status: 'active', balance: '1.00', currency: 'usd',
    transactions: [{ at: 't', merchant: 'Shop 3782 822463 10005', amount: '-1', currency: 'usd' }, { at: 't', merchant: 'x 4111-1111-1111-1111', amount: '-1', currency: 'usd' }] })!;
  const out = JSON.stringify(c);
  assert.doesNotMatch(out, /822463|1111-1111/);
  assert.equal(c.last4, '0005');
});

// Pure modules (no secrets, no database) stay importable by node --test and by the app contract, so they are listed by name.
const PURE = new Set(['src/server/glance-view.ts', 'src/server/investor-link.ts', 'src/server/mail-limits.ts', 'src/server/page-faults.ts', 'src/server/send-outcome.ts', 'src/server/mobile-account-lib.ts', 'src/server/mobile-limits.ts', 'src/server/mobile-public-blocks.ts', 'src/server/mobile-push.ts']);

test('server modules never reach the browser bundle', () => {
  for (const f of SRC.filter((x) => x.startsWith('src/server/') && !x.includes('/actions/') && !PURE.has(x))) assert.match(read(f), /^import 'server-only';/m, f);
});
