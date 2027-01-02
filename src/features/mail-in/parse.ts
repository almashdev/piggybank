import { headersOf, readMail, storable, type Mail } from '@almash/kit/src/mail-in/mime.ts';
import { fromMachine, newWords, sortMail } from '@almash/kit/src/mail-in/sort.ts';
import { isSecret, redact } from '@almash/kit/src/mail-in/redact.ts';
import type { Aside } from '../portal/inbox.ts';

// An email as Amazon SES received it, ready for the inbox: who wrote it, the new words, the emails it answers, its photos and PDF files, and why it is
// set aside when no person wrote it. The kit reads the words and names the machines; it drops files and knows no SES result, so both are here. Pure.
// Strangers write these emails: every step is one pass and every list has an end.
export const MAX_RAW = 15_000_000;   // a 10 MB file with its packing
const MAX_FILES = 5, SMALL_PICTURE = 20_000, MAX_PARTS = 60;

export interface RawFile { name: string; bytes: Uint8Array }
/** What SES found out about the email. A part it did not check is unknown, never good. */
export interface Checks { spam: boolean; virus: boolean; /** scanned, and no virus in it */ clean: boolean; proven: boolean; forged: boolean }
export interface Incoming { from: string; name: string; subject: string; body: string; whole: string; message_id: string; refs: string[]; proven: boolean; why: Aside | null; note: string; files: RawFile[] }

const text = (bytes: Uint8Array): string => { try { return new TextDecoder('utf-8', { fatal: true }).decode(bytes); } catch { return new TextDecoder('windows-1252').decode(bytes); } };
const cut = (raw: string): [string, string, string] => { const m = /\r?\n\r?\n/.exec(raw); return m ? [raw.slice(0, m.index), m[0], raw.slice(m.index + m[0].length)] : [raw, '', '']; };
const param = (v: string, name: string): string => { const m = new RegExp(`(?:^|;)\\s*${name}\\*?\\s*=\\s*(?:"([^"]*)"|([^";\\s]+))`, 'i').exec(v); return (m?.[1] ?? m?.[2] ?? '').trim(); };

/** The email without its files, and the files. A forwarded email inside this one is named, never read as this person's words. */
export function pullFiles(raw: string): { slim: string; files: RawFile[]; left: string[] } {
  const files: RawFile[] = [], left: string[] = [];
  let parts = 0;
  const walk = (piece: string, depth: number): string | null => {
    const [head, gap, body] = /^\r?\n/.test(piece) && depth ? ['', piece.match(/^\r?\n/)![0], piece.replace(/^\r?\n/, '')] : cut(piece), h = headersOf(head);
    const ct = h['content-type'] ?? 'text/plain', type = ct.split(';')[0]!.trim().toLowerCase(), cd = h['content-disposition'] ?? '';
    if (++parts > MAX_PARTS || depth > 6) return null;
    if (type.startsWith('multipart/')) {
      const mark = param(ct, 'boundary');
      if (!mark) return piece;
      const out = [''];
      for (const chunk of `\n${body}`.split(`\n--${mark}`).slice(1)) {
        if (chunk.startsWith('--')) break;
        const nl = chunk.indexOf('\n'), kept = nl < 0 ? null : walk(chunk.slice(nl + 1), depth + 1);
        if (kept !== null) out.push(`\n--${mark}\n${kept}`);
      }
      return `${head}${gap}${out.join('')}\n--${mark}--\n`;
    }
    const attached = /^attachment/i.test(cd), name = param(cd, 'filename') || param(ct, 'name');
    if ((type === 'text/plain' || type === 'text/html') && !attached) return piece;
    const said = storable(name.replace(/^utf-8''/i, '').replace(/%20/g, ' ').replace(/[\r\n"<>\\/]/g, ' ').trim(), 60) || (type === 'message/rfc822' ? 'an attached email' : type.startsWith('image/') ? 'photo' : 'a file');
    if (type === 'message/rfc822' || (h['content-transfer-encoding'] ?? '').trim().toLowerCase() !== 'base64') { left.push(said); return null; }
    const bytes = new Uint8Array(Buffer.from(body, 'base64'));
    // the logo in somebody's signature is no photo they sent
    if (type.startsWith('image/') && !attached && bytes.length < SMALL_PICTURE) return null;
    if (files.length >= MAX_FILES) left.push(said); else files.push({ name: said, bytes });
    return null;
  };
  return { slim: walk(raw, 0) ?? '', files, left };
}

const ids = (v: string): string[] => [...v.slice(0, 20_000).matchAll(/<([^<>\s]{3,300})>/g)].map((m) => m[1]!);
// somebody who asks for our own partner programme, or about their card, is no advert
const ASKS_US = /\byour (affiliate|referral|partner)\w* (program|programme)\b|\bmy (piggybank )?(card|top-?up)\b/i;

/** Why no person waits for an answer to this email, or null. In doubt null: a person is never lost. */
export function whyAside(m: Mail, c: Checks, ours: readonly string[]): Aside | null {
  const h = m.headers, list = !!(h['list-id'] || h['list-unsubscribe']) || /^(bulk|list)$/i.test((h.precedence ?? '').trim());
  if (c.virus) return 'virus';
  if (ours.includes(m.from)) return 'loop';
  if (c.forged) return 'forged';
  if (/^multipart\/report\b/i.test(h['content-type'] ?? '') || /^(mailer-daemon|postmaster)@/i.test(m.from)) return 'bounce';
  if (c.spam) return 'spam';
  const r = sortMail(m, ASKS_US, (fromMachine(m) || m.automated) && isSecret(m.subject, m.text));
  return r === 'automatic' && list && !fromMachine(m) ? 'list' : r;
}

// nobody waits behind these, so their files are dropped; the database has the same list
const NO_FILES: readonly Aside[] = ['virus', 'code', 'bank', 'forged', 'bounce', 'loop'];
/** The email for the database, or null when it names no one sender. `id` stands in for a missing Message-ID. */
export function readIncoming(bytes: Uint8Array, id: string, c: Checks, ours: readonly string[]): Incoming | null {
  const raw = text(bytes).replace(/^\uFEFF/, ''), { slim, files, left } = pullFiles(raw);
  const m = readMail(slim) ?? readMail(`Message-ID: <${id}@received>\r\n${slim}`);
  if (!m) return null;
  const why = whyAside(m, c, ours), secret = why === 'code', all = storable(redact(m.text), 60_000), body = storable(redact(newWords(m.text)), 20_000);
  return { from: m.from, name: storable(m.fromName, 120), subject: secret ? 'A sign-in code' : storable(m.subject, 300), body: secret ? 'Its words are not kept.' : body, whole: secret || all === body ? '' : all,
    message_id: m.messageId, refs: [...new Set([...ids(m.headers.references ?? ''), ...ids(m.headers['in-reply-to'] ?? '')])].slice(-20), proven: c.proven, why, note: leftOut(left), files: why && NO_FILES.includes(why) ? [] : files };
}
/** The note under a message whose files are not all here. */
export const leftOut = (names: readonly string[]): string => (names.length ? `Left out: ${names.slice(0, 8).join(', ')}. We keep JPEG and PNG photos and PDF files, at most ${MAX_FILES} in one email.`.slice(0, 500) : '');
export const notScanned = (names: readonly string[]): string => (names.length ? `Left out, not scanned for viruses: ${names.slice(0, 8).join(', ')}. Ask the person to send ${names.length === 1 ? 'it' : 'them'} again.`.slice(0, 500) : '');
