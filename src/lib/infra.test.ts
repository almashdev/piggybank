import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash, verify } from 'node:crypto';
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vapidHeader, vapidPublicKeyObject } from '../integrations/push/index.ts';
import { verifyPassword } from './auth/password.ts';

test('sql errors in the deploy log: the value part is hidden, the rest is kept', () => {
  const mask = (t: string) => execFileSync('sed', ['-E', '-f', 'infra/mask-sql-errors.sed'], { input: t, encoding: 'utf8' });
  const a = mask('ERROR:  malformed record literal: "(abc,def@x.ca)"\nDETAIL:  Key (email)=(a@b.ca) already exists.\nDETAIL:  Failing row contains (1, secret).\n');
  assert.ok(a.includes('malformed record literal: (value hidden'));
  assert.ok(!/a@b\.ca|secret|abc,def/.test(a));
  assert.ok(a.includes('ERROR:  malformed record'));
});

// ses_report (infra/lib/deploy.sh) names what is missing and never prints a value.
function reportErr(env: string): string {
  const home = mkdtempSync(join(tmpdir(), 'pbtest-'));
  mkdirSync(join(home, 'env'));
  writeFileSync(join(home, 'env', 'pb.env'), env);
  const script = `source infra/lib/common.sh; ` + readFileSync('infra/lib/deploy.sh', 'utf8').match(/ses_report\(\) \{[\s\S]*?\n\}\n/)![0] + ` ses_report pb 2>&1`;
  return execFileSync('bash', ['-c', script], { env: { ...process.env, PB_HOME: home }, encoding: 'utf8' });
}
test('the deploy says whether email goes through Amazon SES and names a missing key, never a value', () => {
  const ok = reportErr("AWS_SES_ACCESS_KEY_ID='AKIAXXXX'\nAWS_SES_SECRET_ACCESS_KEY='topsecret'\n");
  assert.ok(ok.includes('every email goes through Amazon SES (region ca-central-1)'));
  assert.ok(!/AKIAXXXX|topsecret/.test(ok));
  const off = reportErr("AWS_SES_ACCESS_KEY_ID='AKIAXXXX'\n");
  assert.ok(off.includes('Amazon SES is off for pb: AWS_SES_SECRET_ACCESS_KEY not set'));
  assert.ok(!off.includes('AKIAXXXX'));
});

// ---------------------------------------------------------------------------- the server files (REQ-077, REQ-011)
const text = (p: string) => readFileSync(p, 'utf8');
const tracked = (...paths: string[]) => execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', ...paths], { encoding: 'utf8' }).split('\n').filter((p) => p && existsSync(p));
const bash = (script: string, env: Record<string, string> = {}) => execFileSync('bash', ['-c', script], { env: { ...process.env, PB_SHARE: 'infra', ...env }, encoding: 'utf8' });

test('the site file: www redirect on production, closed to search engines on staging, nothing left to fill in', () => {
  const home = mkdtempSync(join(tmpdir(), 'pbtest-'));
  for (const s of ['piggybank', 'staging']) { mkdirSync(join(home, 'compose/biz', s), { recursive: true }); writeFileSync(join(home, 'compose/biz', s, '.env'), `DOMAIN='${s}.example.test'\n`); }
  const render = (s: string) => bash(`source infra/lib/common.sh; source infra/lib/ops.sh; source infra/lib/deploy.sh; site_render ${s} infra/site.caddy`, { PB_HOME: home });
  const live = render('piggybank'), test = render('staging');
  assert.match(live, /^www\.piggybank\.example\.test \{\n\tredir https:\/\/piggybank\.example\.test\{uri\} permanent/m);
  assert.doesNotMatch(live, /noindex/);
  assert.match(test, /^staging\.example\.test \{[\s\S]*header X-Robots-Tag "noindex, nofollow"/m);
  assert.doesNotMatch(test, /^www/m);
  for (const [t, s] of [[live, 'piggybank'], [test, 'staging']] as const) { assert.doesNotMatch(t, /__[A-Z]+__/); assert.ok(t.includes(`import pb_app ${s}-web:3000`)); }
});
test('the app says noindex by itself on staging', () => {
  assert.match(text('src/proxy.ts'), /STAGING = stageOf\(\) === 'staging'/);
  assert.match(text('src/proxy.ts'), /if \(STAGING\) res\.headers\.set\('x-robots-tag', 'noindex, nofollow'\)/);
  assert.match(text('src/app/robots.txt/route.ts'), /stageOf\(\) === 'staging'/);
});
test('CI tests on the database image the server runs', () => {
  const image = text('infra/compose/pg/.env').match(/^PG_IMAGE='([^']+)'$/m)![1];
  for (const f of ['ci', 'ai-review']) assert.ok(text(`.github/workflows/${f}.yml`).includes(`image: ${image}\n`), f);
});
test('a merge to main deploys only when the server exists, and nothing runs on a schedule', () => {
  const ci = text('.github/workflows/ci.yml'), deploy = ci.slice(ci.indexOf('\n  deploy:'));
  assert.match(ci, /push:\n\s+branches: \[main\]/);
  assert.match(deploy, /needs: \[check, server, native\]/);
  assert.equal(deploy.match(/vars\.SERVER_READY == 'true'/g)?.length, 2);
  assert.match(deploy, /inputs\.target == 'staging' && vars\.STAGING_READY == 'true'/);
  for (const f of tracked('.github/workflows')) assert.doesNotMatch(text(f), /^\s*schedule:/m, f);
});
test('every size leaves room for a deploy and a restore test', () => {
  const rows = text('infra/compose/pg/sizes.conf').split('\n').filter((l) => /^\d/.test(l)).map((l) => l.split(/\s+/));
  const mb = (v: string) => Number(v.slice(0, -1)) * (v.endsWith('g') ? 1024 : 1);
  assert.deepEqual(rows.map((r) => r[0]), ['4', '8', '16', '24']);
  for (const r of rows) {
    assert.equal(r.length, 12, `row ${r[0]}`);
    // the database, two app containers during a switch, Caddy
    assert.ok(mb(r[1]!) + 2 * mb(r[10]!) + 256 <= Number(r[0]) * 1024 * 0.95, `row ${r[0]} asks for more than the server has`);
  }
  const pick = (gb: number, col: string) => bash(`source infra/lib/common.sh; source infra/lib/ops.sh; size_get ${col}`, { PB_SIZE_GB: String(gb) }).trim();
  assert.equal(pick(8, 'mem_limit'), '3g'); assert.equal(pick(12, 'mem_limit'), '3g'); assert.equal(pick(64, 'web_mem'), '1g');
  assert.throws(() => pick(2, 'mem_limit'));
});
test('containers run without write access, extra rights or a way to gain them', () => {
  for (const p of ['pg', 'edge', 'biz']) {
    const y = text(`infra/compose/${p}/docker-compose.yml`);
    assert.match(y, /^ {2,4}read_only: true$/m, p); assert.match(y, /no-new-privileges:true/, p); assert.match(y, /cap_drop:(?: \[ALL\]|\n\s+- ALL)/, p); assert.match(y, /healthcheck:/, p);
  }
  assert.match(text('infra/compose/biz/docker-compose.yml'), /- files:\/data\/files/);
  assert.match(text('infra/compose/biz/docker-compose.yml'), /PB_FILES_DIR: \/data\/files/);
});
test('the migration scan accepts every migration and still finds transaction control', () => {
  const scan = (dir: string) => bash(`source infra/lib/common.sh; source infra/lib/migrate.sh; mig_dirs ${dir}; mig_scan 2>&1`);
  scan('db');
  const dir = mkdtempSync(join(tmpdir(), 'pbtest-'));
  writeFileSync(join(dir, '0001_ok.sql'), "create function app.x() returns text language plpgsql as $f$\nbegin\n  begin\n    null;\n  end;\n  return 'commit;'; -- rollback;\nend $f$;\nselect E'it\\'s; commit;';\n");
  scan(dir);
  for (const bad of ['select 1;\ncommit;', 'BEGIN;\nselect 1;', "select 'a'; rollback;"]) {
    writeFileSync(join(dir, '0002_bad.sql'), bad);
    assert.throws(() => scan(dir), bad);
  }
});
test('the web push key pair made by the server signs an alert', () => {
  const [pub, priv] = bash('source infra/lib/common.sh; source infra/lib/ops.sh; vapid_pair').trim().split(' ');
  assert.equal(Buffer.from(pub!, 'base64url').length, 65); assert.equal(Buffer.from(priv!, 'base64url').length, 32);
  const h = vapidHeader({ publicKey: pub!, privateKey: priv!, subject: 'https://piggybank.example.test' }, 'https://push.example.test/x');
  const [, head, body, sig] = h.match(/t=([^.]+)\.([^.]+)\.([^,]+)/)!;
  assert.ok(verify('sha256', Buffer.from(`${head}.${body}`), { key: vapidPublicKeyObject(pub!), dsaEncoding: 'ieee-p1363' }, Buffer.from(sig!, 'base64url')));
});
test('the first account: a password and a hash the sign-in accepts', async () => {
  const [pw, hash] = execFileSync('node', ['--experimental-strip-types', '--no-warnings', 'scripts/bootstrap-owner.mjs', '--hash'], { encoding: 'utf8' }).split('\n');
  assert.ok(pw!.length >= 12); assert.ok(await verifyPassword(pw!, hash!));
});
test('.env.example names every setting the code and the server read', () => {
  const named = new Set([...text('.env.example').matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]));
  const own = new Set(['NODE_ENV', 'NEXT_RUNTIME', 'APP_VERSION', 'PB_FIRST_PASSWORD']); // set by the image or by hand once
  const missing = new Set<string>();
  for (const f of tracked('src', 'scripts/bootstrap-owner.mjs').filter((p) => /\.(ts|tsx|mjs)$/.test(p) && !/\.test\./.test(p)))
    for (const m of text(f).matchAll(/(?:process\.env|\benv|\be)\.([A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+|TICK)\b/g)) if (!named.has(m[1]!) && !own.has(m[1]!)) missing.add(`${m[1]} (${f})`);
  for (const m of text('infra/lib/ops.sh').matchAll(/ENV_(?:REQUIRED|OPTIONAL)="([^"]+)"/g)) for (const k of m[1]!.split(/\s+/)) if (!named.has(k)) missing.add(`${k} (infra/lib/ops.sh)`);
  assert.deepEqual([...missing], []);
  const all = [...text('.env.example').matchAll(/^([A-Z][A-Z0-9_]*)=/gm)].map((m) => m[1]);
  assert.equal(new Set(all).size, all.length, 'a setting is listed twice');
});
test('no link to a shared hub is left', () => {
  assert.ok(!existsSync('src/app/internal'));
  for (const f of tracked('infra', 'src', '.env.example', '.github').filter((p) => p !== 'src/lib/infra.test.ts')) assert.doesNotMatch(text(f), /HUB_READ_KEY|internal\/v1/, f);
});
// The names are kept as hashes so that this file does not name them either. Package names (@almash/kit) are allowed.
const OTHER_NAMES = new Set(['865668c3c6e85a16', '7dcf2c9b7cf3a807', '8e1bc8145c02ce56', '6d4b9ee62028b809', 'd1d94b3131e493df', '2007d2271f00dc81', 'bffb9a3bf5419489', '6733b79462d66aa4', '9f5ab67c445e7623', '202f62975c153c6b', '0df2cddf90fda5eb', '00eda2bd854274fc']);
test('no other company is named in code, copy or docs', () => {
  const seen = new Map<string, boolean>(), hits: string[] = [];
  const bad = (w: string) => { let r = seen.get(w); if (r === undefined) { r = OTHER_NAMES.has(createHash('sha256').update(w).digest('hex').slice(0, 16)); seen.set(w, r); } return r; };
  for (const f of tracked('src', 'infra', 'scripts', 'emails', 'tests', 'docs', 'db/tests', 'apps', '.github', 'README.md', '.env.example').filter((p) => /\.(tsx?|m?js|sh|sql|md|ya?ml|json|conf|caddy|tmpl|css|txt|example)$|Dockerfile$|Caddyfile$/.test(p) && !p.endsWith('package-lock.json') && p !== 'src/lib/infra.test.ts')) {
    const t = text(f).replace(/@almash\/[\w./-]+|'@almash'|almashdev\/almash#|@almash\\\/kit|\balmash-(component-rules|kit)/gi, ' ');
    for (const w of new Set(t.toLowerCase().match(/[a-z]{4,}/g) ?? [])) if (bad(w)) hits.push(`${f}: ${w[0]}...`);
  }
  assert.deepEqual(hits, []);
});
