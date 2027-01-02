import { createHash } from 'node:crypto';
import { verifySns, type VerifyOptions } from '@almash/kit/src/email/sns.ts';
import { headersOf, oneAddress, storable } from '@almash/kit/src/mail-in/mime.ts';
import { checkUpload, storageKey } from '@almash/kit/src/security/upload.ts';
import type { Store } from '@almash/kit/src/storage/s3.ts';
import { leftOut, MAX_RAW, notScanned, readIncoming, type Checks } from './parse.ts';

// From the notice of Amazon SES to a row in the inbox. SES puts the whole email in a private bucket and tells us through an SNS topic; nothing in the
// notice is believed before its signature is checked. When anything fails the notice is answered with 503 and SNS sends it again: the database knows
// an email it has, so a second notice changes nothing. Everything from outside is passed in, so the tests use this same code.
export interface Deps { topic: string; bucket: string; /** the bucket SES writes to */ mail: Store; /** the private files of this site */ files: Store; take: (p: Record<string, unknown>) => Promise<{ aside?: string | null; duplicate?: boolean; ignored?: boolean; /** no answer can go to this sender: the email stays in the bucket and the team is told */ unread?: boolean; /** the files stand with the message */ files?: boolean }>;
  /** our own addresses: an email from one of them is a loop */ ours: readonly string[]; maxFileBytes: number; confirm: (url: string) => Promise<unknown>; verify?: VerifyOptions }
interface Notice { notificationType?: string; mail?: { messageId?: string; commonHeaders?: { from?: string[]; subject?: string; messageId?: string } };
  receipt?: { spamVerdict?: V; virusVerdict?: V; dmarcVerdict?: V; dmarcPolicy?: string; action?: { type?: string; bucketName?: string; objectKey?: string } } }
interface V { status?: string }

const verdicts = (r: NonNullable<Notice['receipt']>): Checks => ({ spam: r.spamVerdict?.status === 'FAIL', virus: r.virusVerdict?.status === 'FAIL', clean: r.virusVerdict?.status === 'PASS', proven: r.dmarcVerdict?.status === 'PASS', forged: r.dmarcVerdict?.status === 'FAIL' && /^(reject|quarantine)$/i.test(r.dmarcPolicy ?? '') });

export async function receive(raw: string, d: Deps): Promise<{ status: number; say: string }> {
  const v = await verifySns(raw, { ...d.verify, topicArn: d.topic });
  if (!v.ok) return { status: 400, say: 'invalid signature' };
  if (v.message.Type === 'SubscriptionConfirmation' && v.message.SubscribeURL) { await d.confirm(v.message.SubscribeURL); return { status: 200, say: 'confirmed' }; }
  let n: Notice;
  try { n = JSON.parse(v.message.Message ?? '') as Notice; } catch { return { status: 200, say: 'not an email' }; }   // the line SES sends when the rule is made
  const id = n.mail?.messageId, key = n.receipt?.action?.objectKey;
  if (n.notificationType !== 'Received' || !id || !key || !n.receipt) return { status: 200, say: 'not an email' };
  if (n.receipt.action?.bucketName !== d.bucket) return { status: 400, say: 'another bucket' };
  return { status: 200, say: await takeObject(key, id, verdicts(n.receipt), d, n.mail?.commonHeaders) };
}

/** One email out of the bucket, into the inbox, and then out of the bucket. `at` is when it came, for one that is found later. */
export async function takeObject(key: string, id: string, known: Checks | null, d: Deps, head?: { from?: string[]; subject?: string; messageId?: string }, at?: string): Promise<string> {
  const o = await d.mail.get(key);
  if (!o) return 'taken already';
  const checks = known ?? headerChecks(o.body), h = headersOf(new TextDecoder().decode(o.body.slice(0, 200_000)).split(/\r?\n\r?\n/)[0]!);
  const sender = storable(head?.from?.join(', ') ?? h.from ?? '', 200), subject = storable(head?.subject ?? h.subject ?? '', 300), base = { ses_id: id, sender, at, subject, why: checks.virus ? 'virus' : checks.spam ? 'spam' : null };
  if (o.body.length > MAX_RAW) {   // never lost: who wrote it and what about, and what to ask them
    const r = await d.take({ ...base, from: oneAddress(head?.from?.[0] ?? h.from ?? ''), body: 'This email is larger than 15 MB, so its words and files are not here. Ask for a smaller one.', message_id: head?.messageId ?? h['message-id'] ?? '', proven: checks.proven });
    if (r.unread) return 'kept unread';
    await d.mail.delete(key);
    return 'too large';
  }
  const m = readIncoming(o.body, id, checks, d.ours);
  if (!m) {   // no sender or several: nobody to answer, and still never thrown away unseen
    if ((await d.take({ ...base, from: '' })).unread) return 'kept unread';
    await d.mail.delete(key);
    return 'ignored';
  }
  const kept: Array<{ key: string; name: string; type: string; bytes: number; sha256: string }> = [], left: string[] = [], unsafe: string[] = [];
  let used = false;
  try {
    for (const f of m.files) {
      if (!checks.clean) { unsafe.push(f.name); continue; }   // only what Amazon scanned and found clean
      const c = checkUpload(f.bytes, { kind: 'image_or_pdf', maxBytes: d.maxFileBytes });
      if (!c.ok) { left.push(f.bytes.length > d.maxFileBytes ? `${f.name} (too large)` : f.name); continue; }
      const k = storageKey('email', c.ext);
      await d.files.put(k, f.bytes, c.contentType);
      kept.push({ key: k, name: f.name, type: c.contentType, bytes: f.bytes.length, sha256: createHash('sha256').update(f.bytes).digest('hex') });
    }
    const { note } = m, rest = { ...m, files: undefined, note: undefined }, r = await d.take({ ...rest, ses_id: id, sender, at, files: kept, note: [note, leftOut(left), notScanned(unsafe)].filter(Boolean).join(' ') });
    used = r.files === true;
    if (r.unread) return 'kept unread';
    await d.mail.delete(key);
    return r.duplicate ? 'had it' : r.ignored ? 'ignored' : r.aside ? `aside: ${r.aside}` : 'in the inbox';
  } finally { if (!used) for (const f of kept) await d.files.delete(f.key).catch(() => undefined); }
}

/** Without the notice: what SES wrote into the email itself. Its own lines stand first; the sender is then never proven. */
function headerChecks(body: Uint8Array): Checks {
  const h = headersOf(new TextDecoder().decode(body.slice(0, 50_000)).split(/\r?\n\r?\n/)[0]!);
  return { spam: /^fail/i.test(h['x-ses-spam-verdict'] ?? ''), virus: /^fail/i.test(h['x-ses-virus-verdict'] ?? ''), clean: /^pass/i.test(h['x-ses-virus-verdict'] ?? ''), proven: false, forged: false };
}

/** Emails whose notice never reached us (we were away longer than SNS tries): older than 70 minutes and still in the bucket. One the inbox cannot show goes after 30 days. */
export async function sweep(list: () => Promise<Array<{ key: string; at: string }>>, d: Deps, now = Date.now()): Promise<number> {
  let n = 0, bad: unknown = null;
  for (const o of (await list()).filter((x) => now - Date.parse(x.at) > 70 * 60_000)) {
    const id = o.key.split('/').pop()!;
    if (id === 'AMAZON_SES_SETUP_NOTIFICATION') { await d.mail.delete(o.key); continue; }
    try {
      if (await takeObject(o.key, id, null, d, undefined, o.at) !== 'kept unread') n++;
      else if (now - Date.parse(o.at) > 30 * 86_400_000) await d.mail.delete(o.key);
    } catch (e) { bad = e; }   // one that fails never holds the others
  }
  if (bad) throw bad instanceof Error ? bad : new Error('an email could not be read');
  return n;
}
/** The names and times in an answer of the S3 list call. */
export const listed = (xml: string): Array<{ key: string; at: string }> => [...xml.matchAll(/<Contents>([\s\S]*?)<\/Contents>/g)].flatMap(([, c]) => {
  const key = /<Key>([^<]{1,400})<\/Key>/.exec(c!)?.[1], at = /<LastModified>([^<]{10,40})<\/LastModified>/.exec(c!)?.[1];
  return key && at ? [{ key: key.replace(/&amp;/g, '&'), at }] : [];
});
