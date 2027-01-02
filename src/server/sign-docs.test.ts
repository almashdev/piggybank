import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { signWords, whoSees } from '../features/documents/words.ts';
import { TEMPLATES } from '../../emails/src/templates.ts';

const read = (p: string) => readFileSync(new URL(p, import.meta.url), 'utf8');
test('each role searches the people it may see, and reads whose documents it sees', () => {
  assert.ok(!/lead|investor|applicant/.test(signWords('growth').find) && /lead/.test(signWords('support').find) && !/investor/.test(signWords('support').find) && /investor/.test(signWords('admin').find));
  assert.match(whoSees({ role: 'growth' }), /Growth desk/); assert.match(whoSees({ role: 'support' }), /Support desk/); assert.equal(whoSees({ role: 'admin' }), whoSees({ role: 'super_admin' }));
  assert.match(whoSees({ role: 'support', roles: ['support', 'growth'] }), /the Support and the Growth desk/);
});
test('the emails of a PDF to sign send questions to the contact page: nobody reads a reply', () => {
  for (const code of ['document_to_sign', 'document_reminder', 'document_signed', 'document_withdrawn', 'staff_document_signed']) {
    const m = TEMPLATES[code]!({ name: 'Una First', number: 'DOC-1001', title: 'Service agreement', due_on: 'January 19, 2027', note: 'The price was wrong', url: 'https://x.example.test/sign/pdf/1' }), all = JSON.stringify(m);
    assert.ok(!/reply to this email/i.test(all), code); assert.ok(all.includes('Service agreement'), code);
    assert.equal(m.category, code.startsWith('staff_') ? 'staff' : 'transactional');
  }
});
test('the app reaches the writes of a PDF only through the routes that check the file and send the emails', () => {
  assert.match(read('./mobile-staff.ts'), /\/\^sign_doc_\/\.test\(name\)/);
});
test('the three jobs of signed PDFs run on the tick', () => { for (const n of ['signed_pdfs', 'signed_pdfs_clear', 'signed_pdfs_check']) assert.ok(read('./jobs.ts').includes(`name: '${n}'`), n); });
