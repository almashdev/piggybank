import { test } from 'node:test';
import assert from 'node:assert/strict';
import { joinDue } from '@almash/kit/email';
import { GO_ALONE, renderEmail } from '../../emails/src/templates.ts';
import { SAMPLES } from '../../emails/src/samples.ts';
import { investorMail } from '../../emails/src/investor.ts';
import { SAFE } from '../../emails/src/brand.ts';
import { investorEmail } from '@almash/kit/src/investor/email.ts';

const F = { site: 'https://staging.example.test', supportEmail: 'support@example.test' };

test('text a person wrote keeps its line breaks', () => {
  for (const [code, k] of [['cardholder_support_reply', 'body'], ['case_update', 'detail'], ['dispute_update', 'detail']] as const) {
    const r = renderEmail(code, { [k]: 'One\nTwo\n\nThree' }, F);
    assert.match(r.html, /One<br>Two<\/p>/, code); assert.match(r.text, /One\nTwo\n\nThree/, code);
  }
});
test('a card frozen by us never says you did it', () => {
  for (const who of ['PiggyBank', 'The card issuer']) assert.doesNotMatch(renderEmail('card_status', { card: '1', status: 'frozen', who }, F).text, /You (did|changed) /);
  assert.match(renderEmail('card_status', { card: '1', status: 'frozen', who: 'You' }, F).text, /You did this/);
});
test('only a statement credit says it can be undone', () => {
  assert.match(renderEmail('points_redeemed', { points: '10', where: 'on your card' }, F).text, /undo it for 10 minutes/);
  for (const where of ['for Mug', 'sent: Mug', 'returned to you: cancelled']) assert.doesNotMatch(renderEmail('points_redeemed', { points: '10', where }, F).text, /undo/);
});
test('sign-in, security, email change and quote emails carry the security line in both parts', () => {
  for (const c of ['cardholder_magic_link', 'cardholder_security_notice', 'cardholder_email_change', 'concierge_quote']) { const r = renderEmail(c, {}, F); assert.ok(r.html.includes(SAFE) && r.text.includes(SAFE), c); }
});
test('an address that no longer signs in is sent to our contact page, not to the sign-in that would open a new account', () => {
  const gone = renderEmail('cardholder_security_notice', { what: 'The address s***@example.test no longer signs in to your account.', gone: 'yes' }, F), still = renderEmail('cardholder_security_notice', { what: 'The password was changed.' }, F);
  assert.match(gone.text, /s\*\*\*@example\.test no longer signs in/); assert.match(gone.html, /\/contact"/); assert.doesNotMatch(gone.text, /sign in with the email link/);
  assert.match(still.text, /sign in with the email link/); assert.match(still.html, /\/account"/);
});
test('the question about a second account says what the other one can do after it', () => {
  assert.match(renderEmail('account_merge_ask', { other: 's***@example.test' }, F).text, /whoever signs in to s\*\*\*@example\.test can use the balance, cards and points of this account/);
});
test('every link follows the configured site address', () => {
  const r = renderEmail('fund_credited', {}, F);
  assert.ok(r.html.includes('https://staging.example.test/account')); assert.ok(!r.html.includes('piggybank.cards'));
});
test('the investor emails are written again in our theme, from what the kit sends', () => {
  const b = { name: 'PiggyBank', origin: F.site, accent: '#000', footer: 'PiggyBank' }, link = `${F.site}/investor/in/abc`;
  const cases = [
    [{ kind: 'sign_in', link }, /30 minutes/], [{ kind: 'invite', link, name: 'Sam Example' }, /Hello Sam/],
    [{ kind: 'document_updated', link, name: 'Sam', title: 'Plan: the long one', section: 'Business plan', version: 2, date: '2026-12-01' }, /New version: Plan: the long one[\s\S]*Section: Business plan\nVersion: 2/]
  ] as const;
  for (const [e, want] of cases) {
    const m = investorMail(investorEmail(b, e), F);
    assert.match(m.text, want); assert.ok(m.html.includes('/email/logo.png') && m.html.includes(link) && m.text.includes(link), e.kind);
  }
});
test('emails that are due together arrive as one, with one header and footer; sign-in, papers and an alarm go alone', () => {
  const vars = SAMPLES as Record<string, string>;
  const due = (code: string) => ({ to: 'sam@example.test', attempts: 0, ...renderEmail(code, vars, F) });
  const sent = joinDue(['job_application_received', 'applicant_result', 'cardholder_magic_link', 'licence_invoice', ...GO_ALONE].map(due));
  assert.deepEqual(sent.map((x) => x.of.length), [2, 1, 1, ...GO_ALONE.map(() => 1)]);
  assert.equal(sent[0]!.row.html.split('<img').length, 2); assert.equal(sent[0]!.row.html.split('</h1>').length, 3);
});
