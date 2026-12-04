import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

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
  const ok = reportErr("AWS_SES_ACCESS_KEY_ID='AKIAXXXX'\nAWS_SES_SECRET_ACCESS_KEY='topsecret'\nRESEND_API_KEY='re_123'\n");
  assert.ok(ok.includes('goes through Amazon SES (region ca-central-1)') && ok.includes('marketing goes through Resend'));
  assert.ok(!/AKIAXXXX|topsecret|re_123/.test(ok));
  const off = reportErr("AWS_SES_ACCESS_KEY_ID='AKIAXXXX'\n");
  assert.ok(off.includes('Amazon SES is off for pb: AWS_SES_SECRET_ACCESS_KEY not set') && off.includes('RESEND_API_KEY not set'));
  assert.ok(!off.includes('AKIAXXXX'));
});
