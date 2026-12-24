import { test } from 'node:test';
import assert from 'node:assert/strict';
import { renderEmail } from '../../emails/src/templates.ts';
import { inkOn, licenseeFrom } from '../../emails/src/licensee.ts';

const brand = { name: 'Alpha <Travel>', logo_url: 'https://alpha.example.test/logo.png', color: '#0055aa' };
test('an order email of a licensee carries its brand and none of ours', () => {
  for (const code of ['concierge_quote', 'concierge_paid', 'concierge_quote_reminder', 'review_request']) {
    const r = renderEmail(code, { offer: 'Hotel nights', amount: '10 USDT', network: 'trc20', minutes: 9 }, { legalEntity: 'Our Co' }, undefined, brand);
    assert.match(r.html, /alpha\.example\.test\/logo\.png/); assert.match(r.html, /#0055aa/); assert.match(r.html, /Alpha &lt;Travel&gt;/);
    assert.doesNotMatch(r.html.replace(/https:\/\/piggybank\.cards\/[a-z/]*/g, ''), /piggy|Our Co|#ff4fa3/i, code);
    assert.doesNotMatch(r.subject, /piggy/i);
  }
});
test('without a licensee brand the email is ours', () => assert.match(renderEmail('concierge_paid', { offer: 'x' }, {}, undefined, null).html, /Piggy/));
test('the sender name cannot break the From line', () => {
  assert.equal(licenseeFrom('Alpha "x"\r\nBcc: a@b.c', 'hello@alpha.example.test'), '"Alpha xBcc: a@b.c" <hello@alpha.example.test>');
  assert.equal(licenseeFrom('Alpha', null), null);
});
test('button text reads on light and dark colours', () => { assert.equal(inkOn('#ffee00'), '#111111'); assert.equal(inkOn('#0055aa'), '#ffffff'); });
