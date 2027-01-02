import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createSign } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { stringToSign, type SnsMessage } from '@almash/kit/src/email/sns.ts';
import { MemoryStore } from '@almash/kit/src/storage/s3.ts';
import { pullFiles, readIncoming, type Checks } from './parse.ts';
import { listed, receive, sweep, type Deps } from './receive.ts';

const OK: Checks = { spam: false, virus: false, clean: true, proven: true, forged: false }, OURS = ['hello@piggybank.cards', 'support@piggybank.cards'];
const enc = (s: string) => new TextEncoder().encode(s);
const mail = (head: string, body = 'How do I get a card?') => enc(`From: "Ana Example" <ana@people.example>\r\nTo: support@piggybank.cards\r\nSubject: A question\r\nMessage-ID: <a1@people.example>\r\n${head}\r\n\r\n${body}`);
const read = (b: Uint8Array, c: Partial<Checks> = {}) => readIncoming(b, 'ses1', { ...OK, ...c }, OURS);
const PNG = Buffer.concat([Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex'), Buffer.alloc(30_000, 7)]);
const b64 = (b: Buffer) => b.toString('base64').replace(/.{76}/g, '$&\r\n');
const file = (type: string, name: string, b: Buffer, cd = 'attachment') => `Content-Type: ${type}; name="${name}"\r\nContent-Disposition: ${cd}; filename="${name}"\r\nContent-Transfer-Encoding: base64\r\n\r\n${b64(b)}\r\n`;
const withFiles = (...f: string[]) => mail('MIME-Version: 1.0\r\nContent-Type: multipart/mixed; boundary="M"', `--M\r\nContent-Type: multipart/alternative; boundary="A"\r\n\r\n--A\r\nContent-Type: text/plain; charset=utf-8\r\n\r\nSee the photo.\r\n\r\nOn Fri, Jan 1, 2027, PiggyBank wrote:\r\n> Send a photo.\r\n--A\r\nContent-Type: text/html\r\n\r\n<p>See the photo.</p>\r\n--A--\r\n${f.map((x) => `--M\r\n${x}`).join('')}--M--\r\n`);

test('a person: the new words alone, the whole beside them, what it answers, and nothing set aside', () => {
  const m = read(mail('In-Reply-To: <s1@eu.mail.example>\r\nReferences: <a0@people.example>\r\n <s1@eu.mail.example>', 'Thanks. And the fee?\r\n\r\nOn Fri, Jan 1, 2027, PiggyBank wrote:\r\n> USDT works.'))!;
  assert.equal(m.why, null); assert.equal(m.body, 'Thanks. And the fee?'); assert.match(m.whole, /USDT works/); assert.deepEqual(m.refs, ['a0@people.example', 's1@eu.mail.example']);
  assert.equal(m.from, 'ana@people.example'); assert.equal(m.name, 'Ana Example'); assert.equal(m.proven, true);
  assert.equal(read(mail('', 'My password is hunter22 and my card 4111 1111 1111 1111'))!.body, 'My password is [removed] and my card [card number removed]');
});

test('machines and adverts are set aside with the reason; a person is never', () => {
  const why = (b: Uint8Array, c?: Partial<Checks>) => read(b, c)!.why, from = (a: string, subject = 'Hello', head = 'X-A: 1', body = 'Words') => enc(`From: <${a}>\r\nSubject: ${subject}\r\nMessage-ID: <x@y.example>\r\n${head}\r\n\r\n${body}`);
  assert.equal(why(mail('Auto-Submitted: auto-replied')), 'automatic');
  assert.equal(why(mail('List-Unsubscribe: <https://shop.example/stop>')), 'list');
  assert.equal(why(from('no-reply@shop.example')), 'automatic');
  assert.equal(why(from('no-reply@shop.example', 'Your receipt from Shop')), 'receipt');
  assert.equal(why(from('mailer-daemon@mail.example', 'Undelivered')), 'bounce');
  assert.equal(why(from('ana@people.example', 'Delivery failed', 'Content-Type: multipart/report; boundary=x')), 'bounce');
  assert.equal(why(from('support@piggybank.cards')), 'loop');
  assert.equal(why(from('sam@agency.example', 'SEO services', 'X-A: 1', 'We offer SEO services.')), 'pitch');
  assert.equal(why(from('sam@people.example', 'Question', 'X-A: 1', 'How does your affiliate program work?')), null);
  assert.equal(why(from('sam@people.example', 'I get no sign-in code', 'X-A: 1', 'My sign-in code does not arrive.')), null);
  assert.equal(why(mail(''), { spam: true }), 'spam'); assert.equal(why(mail(''), { virus: true }), 'virus'); assert.equal(why(mail(''), { forged: true }), 'forged');
  const code = read(from('no-reply@bank.example', '123456 is your code', 'X-A: 1', 'Your security code is 123456'))!;
  assert.equal(code.why, 'code'); assert.doesNotMatch(JSON.stringify(code), /123456/);
});

test('photos and PDF files come out; a logo is skipped, the rest is named', () => {
  const m = read(withFiles(file('image/png', 'photo one.png', PNG), file('image/png', 'logo.png', PNG.subarray(0, 900), 'inline'), `Content-Type: message/rfc822\r\n\r\nFrom: eve@people.example\r\n\r\nhidden words\r\n`, `Content-Type: text/csv; name="a.csv"\r\n\r\n1,2\r\n`))!;
  assert.deepEqual(m.files.map((f) => [f.name, f.bytes.length]), [['photo one.png', PNG.length]]);
  assert.equal(m.body, 'See the photo.'); assert.doesNotMatch(m.whole, /hidden words/);
  assert.match(m.note, /^Left out: an attached email, a\.csv\. We keep JPEG/);
  assert.equal(pullFiles(new TextDecoder().decode(withFiles(...Array.from({ length: 7 }, (_, i) => file('image/png', `${i}.png`, PNG))))).files.length, 5);
});

test('odd emails are read or refused, never an error: no message id, two senders, old letters, a broken boundary', () => {
  assert.equal(read(enc('From: ana@people.example\r\nSubject: Hi\r\n\r\nHello'))!.message_id, 'ses1@received');
  assert.equal(read(enc('From: a@people.example, b@people.example\r\nMessage-ID: <x@y>\r\n\r\nHello')), null);
  assert.equal(read(Buffer.from('From: ana@people.example\r\nMessage-ID: <x@y>\r\n\r\ncaf\xe9', 'latin1'))!.body, 'caf\u00e9');
  assert.ok(read(mail('Content-Type: multipart/mixed; boundary="Z"', '--Z\r\nContent-Type: text/plain\r\n\r\nno end')));
  assert.ok(read(enc(`From: ana@people.example\r\nMessage-ID: <x@y>\r\nContent-Type: multipart/mixed; boundary=a\r\n\r\n${'--a\r\nContent-Type: multipart/mixed; boundary=a\r\n\r\n'.repeat(3000)}`)));
});

// ---- the webhook, with a throwaway key and a certificate for sns.amazonaws.com made for this run only
const dir = mkdtempSync(join(tmpdir(), 'pb-mail-in-'));
execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', join(dir, 'k.pem'), '-out', join(dir, 'c.pem'), '-days', '3', '-subj', '/CN=sns.amazonaws.com'], { stdio: 'ignore' });
const key = readFileSync(join(dir, 'k.pem'), 'utf8'), cert = readFileSync(join(dir, 'c.pem'), 'utf8');
rmSync(dir, { recursive: true, force: true });
const TOPIC = 'arn:aws:sns:ca-central-1:123456789012:inbox';
const signed = (message: unknown, over: Partial<SnsMessage> = {}): string => {
  const m: SnsMessage = { Type: 'Notification', MessageId: 'n1', TopicArn: TOPIC, Message: typeof message === 'string' ? message : JSON.stringify(message), Timestamp: new Date().toISOString(), SignatureVersion: '2', Signature: '', SigningCertURL: 'https://sns.ca-central-1.amazonaws.com/SimpleNotificationService-1.pem', ...over };
  m.Signature = createSign('RSA-SHA256').update(stringToSign(m)!).sign(key, 'base64');
  return JSON.stringify(m);
};
const notice = (o: { virus?: string; spam?: string; dmarc?: string; policy?: string; bucket?: string } = {}) => ({ notificationType: 'Received', mail: { messageId: 'ses1', commonHeaders: { from: ['Ana <ana@people.example>'], subject: 'Big' } },
  receipt: { spamVerdict: { status: o.spam ?? 'PASS' }, virusVerdict: { status: o.virus ?? 'PASS' }, dmarcVerdict: { status: o.dmarc ?? 'PASS' }, dmarcPolicy: o.policy, action: { type: 'S3', bucketName: o.bucket ?? 'box', objectKey: 'ses1' } } });
const world = (answer: () => { aside?: string | null; duplicate?: boolean; ignored?: boolean; unread?: boolean; files?: boolean } = () => ({ aside: null, files: true })) => {
  const took: Array<Record<string, unknown>> = [], confirmed: string[] = [], box = new MemoryStore(), files = new MemoryStore();
  const d: Deps = { topic: TOPIC, bucket: 'box', mail: box, files, ours: OURS, maxFileBytes: 1_000_000, take: async (p) => { took.push(p); return answer(); }, confirm: async (u) => { confirmed.push(u); }, verify: { fetchCert: async () => cert } };
  return { d, took, confirmed, box, files };
};

test('only our topic, signed: anything else is refused and reads nothing', async () => {
  const w = world(); await w.box.put('ses1', mail(''), 'x');
  assert.equal((await receive(signed(notice()).replace('Received', 'received'), w.d)).status, 400);
  assert.equal((await receive(signed(notice(), { TopicArn: `${TOPIC}-other` }), w.d)).status, 400);
  assert.equal((await receive('{}', w.d)).status, 400);
  assert.equal((await receive(signed(notice({ bucket: 'another' })), w.d)).status, 400);
  assert.equal(w.took.length, 0); assert.equal(w.box.files.size, 1);
  assert.equal((await receive(signed('hello', { Type: 'SubscriptionConfirmation', Token: 't', SubscribeURL: 'https://sns.ca-central-1.amazonaws.com/?Action=ConfirmSubscription' }), w.d)).say, 'confirmed');
  assert.equal(w.confirmed.length, 1);
  assert.equal((await receive(signed('Successfully validated SNS topic'), w.d)).status, 200);
});

test('an email goes in with its photo and leaves the bucket; the same notice again changes nothing', async () => {
  const w = world(); await w.box.put('ses1', withFiles(file('image/png', 'one.png', PNG), file('application/pdf', 'fake.pdf', Buffer.from('MZ not a pdf'))), 'x');
  assert.deepEqual(await receive(signed(notice()), w.d), { status: 200, say: 'in the inbox' });
  const p = w.took[0]!, f = p.files as Array<{ key: string; type: string }>;
  assert.equal(p.ses_id, 'ses1'); assert.equal(p.proven, true); assert.equal(f.length, 1); assert.equal(f[0]!.type, 'image/png'); assert.match(f[0]!.key, /^email\/\d{4}\/\d{2}\/[0-9a-f-]{36}\.png$/); assert.match(String(p.note), /fake\.pdf/);
  assert.equal(w.files.files.size, 1); assert.equal(w.box.files.size, 0);
  assert.equal((await receive(signed(notice()), w.d)).say, 'taken already'); assert.equal(w.took.length, 1);
});

test('what the database keeps no file of leaves none; a failure leaves the email for the next try', async () => {
  for (const a of [{ aside: 'virus', files: false }, { duplicate: true }, { ignored: true }]) { const w = world(() => a); await w.box.put('ses1', withFiles(file('image/png', 'one.png', PNG)), 'x'); await receive(signed(notice({ spam: 'FAIL' })), w.d); assert.equal(w.files.files.size, 0); assert.equal(w.box.files.size, 0); assert.equal(w.took[0]!.why, 'spam'); }
  const w = world(() => { throw new Error('down'); }); await w.box.put('ses1', withFiles(file('image/png', 'one.png', PNG)), 'x');
  await assert.rejects(receive(signed(notice()), w.d), /down/); assert.equal(w.files.files.size, 0); assert.equal(w.box.files.size, 1);
});

test('a sender that is not proven says so; a forged one is set aside; one that is too large stays as a line', async () => {
  const w = world(); await w.box.put('ses1', mail(''), 'x'); await receive(signed(notice({ dmarc: 'GRAY' })), w.d); assert.equal(w.took[0]!.proven, false); assert.equal(w.took[0]!.why, null);
  await w.box.put('ses1', mail(''), 'x'); await receive(signed(notice({ dmarc: 'FAIL', policy: 'reject' })), w.d); assert.equal(w.took[1]!.why, 'forged');
  await w.box.put('ses1', new Uint8Array(15_000_001).fill(65), 'x'); await receive(signed(notice()), w.d);
  assert.equal(w.took[2]!.from, 'ana@people.example'); assert.match(String(w.took[2]!.body), /larger than 15 MB/); assert.equal(w.box.files.size, 0);
});

test('an email whose notice never came is found after an hour, unproven, and one that fails holds no other', async () => {
  const w = world(); await w.box.put('in/old', enc(`X-SES-Spam-Verdict: FAIL\r\n${new TextDecoder().decode(mail(''))}`), 'x'); await w.box.put('new', mail(''), 'x'); await w.box.put('AMAZON_SES_SETUP_NOTIFICATION', enc('x'), 'x');
  const at = (m: number) => new Date(Date.now() - m * 60_000).toISOString(), take = w.d.take;
  w.d.take = async (p) => { if (p.ses_id === 'bad') throw new Error('no'); return take(p); }; await w.box.put('bad', mail(''), 'x');
  await assert.rejects(sweep(async () => [{ key: 'bad', at: at(90) }, { key: 'in/old', at: at(90) }, { key: 'AMAZON_SES_SETUP_NOTIFICATION', at: at(90) }, { key: 'new', at: at(5) }], w.d), /no/);
  assert.deepEqual(w.took.map((p) => [p.ses_id, p.why, p.proven]), [['old', 'spam', false]]); assert.deepEqual([...w.box.files.keys()].sort(), ['bad', 'new']);
  assert.deepEqual(listed('<R><Contents><Key>a&amp;b</Key><LastModified>2027-01-01T00:00:00.000Z</LastModified></Contents></R>'), [{ key: 'a&b', at: '2027-01-01T00:00:00.000Z' }]);
});

test('files of an email that is set aside stay with it; those of a virus, a secret or a forged sender do not', async () => {
  const w = world(() => ({ aside: 'too_many', files: true })); await w.box.put('ses1', withFiles(file('image/png', 'one.png', PNG)), 'x'); await receive(signed(notice()), w.d);
  assert.equal(w.files.files.size, 1); assert.equal(w.box.files.size, 0);
  const b = withFiles(file('image/png', 'one.png', PNG));
  assert.equal(read(b, { spam: true })!.files.length, 1); assert.equal(read(b, { virus: true })!.files.length, 0); assert.equal(read(b, { forged: true })!.files.length, 0);
});

test('a file is kept only when Amazon scanned it and found nothing; else the message says what is missing', async () => {
  for (const virus of ['GRAY', 'PROCESSING_FAILED']) {
    const w = world(); await w.box.put('ses1', withFiles(file('image/png', 'one.png', PNG)), 'x'); await receive(signed(notice({ virus })), w.d);
    assert.equal(w.files.files.size, 0); assert.deepEqual(w.took[0]!.files, []); assert.match(String(w.took[0]!.note), /^Left out, not scanned for viruses: one\.png\. Ask the person to send it again\.$/); assert.equal(w.took[0]!.why, null);
  }
  const at = new Date(Date.now() - 90 * 60_000).toISOString(), raw = new TextDecoder('latin1').decode(withFiles(file('image/png', 'one.png', PNG)));
  for (const [head, n] of [['', 0], ['X-SES-Virus-Verdict: PASS\r\n', 1]] as const) { const w = world(); await w.box.put('old', Buffer.from(head + raw, 'latin1'), 'x'); await sweep(async () => [{ key: 'old', at }], w.d); assert.equal(w.files.files.size, n); }
});

test('an email nobody can answer stays in the bucket, the team is told, and it goes after 30 days', async () => {
  const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  for (const from of ['j\u00f6rg@people.example', 'a@people.example, b@people.example']) {
    const w = world(() => ({ unread: true })); await w.box.put('ses1', enc(`From: ${from}\r\nSubject: Hello\r\nMessage-ID: <x@y>\r\n\r\nHelp`), 'x');
    const n = notice(); n.mail.commonHeaders = { from: [from], subject: 'Hello' };
    assert.equal((await receive(signed(n), w.d)).say, 'kept unread'); assert.equal(w.took[0]!.sender, from); assert.equal(w.took[0]!.subject, 'Hello'); assert.equal(w.box.files.size, 1);
    assert.equal(await sweep(async () => [{ key: 'ses1', at: day(29) }], w.d), 0); assert.equal(w.took[1]!.at, day(29).slice(0, 10) === String(w.took[1]!.at).slice(0, 10) ? w.took[1]!.at : ''); assert.equal(w.box.files.size, 1);
    await sweep(async () => [{ key: 'ses1', at: day(31) }], w.d); assert.equal(w.box.files.size, 0);
  }
  const big = world(() => ({ unread: true })); await big.box.put('ses1', new Uint8Array(15_000_001).fill(65), 'x'); await receive(signed(notice()), big.d); assert.equal(big.box.files.size, 1);
  const virus = world(() => ({ ignored: true })); await virus.box.put('ses1', enc('Subject: x\r\n\r\nx'), 'x'); await receive(signed(notice({ virus: 'FAIL' })), virus.d); assert.equal(virus.took[0]!.why, 'virus'); assert.equal(virus.box.files.size, 0);
});
