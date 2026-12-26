import 'server-only';
import { completeSignature, createSignRequest, prepareContent, runPdfJobs, sha256Hex, signPage, type EsignDb, type PdfJob, type SignInput, type SignRequestInput } from '@almash/kit/src/esign/index.ts';
import { agreementPdf, appendCertificate } from '@almash/kit/src/esign/pdf.ts';
import { call } from '@/lib/db/repo';
import { ORIGIN } from '@/lib/site';
import { fileStore } from './files';
import { queueEmail } from './mail';

// Documents to sign (kit esign): a published text with {{fields}} filled for one person, a private link, a typed
// signature, and a signed PDF with its certificate made by the minute tick. The database holds every rule.
export const esignDb: EsignDb = { rpc: <T,>(fn: string, args: Record<string, unknown> = {}) => call<T>(fn, args) };
export const FOOTER = 'PiggyBank, piggybank.cards';
export const askToSign = (i: Omit<SignRequestInput, 'footer'>) => createSignRequest(esignDb, { ...i, footer: FOOTER });
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]{2,}$/;
/** A published document to one person, from the website or the app: their name and the fields go in, and a private link goes out by
 *  email. The link is given back once, to pass on by hand. `docs` reads the published documents as the Admin who sends. */
export async function sendToSign(staffId: string, docs: () => Promise<{ agreements: Array<{ kind: string; title: string }> }>, to: { kind: string; name: string; email: string; subject?: string }, filled: Array<[string, string]>): Promise<{ ok: string; link: string } | { error: string }> {
  const name = to.name.trim(), email = to.email.trim().toLowerCase();
  if (name.length < 2 || !EMAIL.test(email)) return { error: 'Enter the full name and a valid email address of the person who signs.' };
  const fields: Record<string, string> = { name, email, date: new Date().toLocaleDateString('en-CA', { timeZone: 'America/Toronto', year: 'numeric', month: 'long', day: 'numeric' }) };
  for (const [k, v] of filled) fields[k] = v.trim();
  const doc = (await docs()).agreements.find((a) => a.kind === to.kind);
  if (!doc) return { error: 'Choose a document first.' };
  try {
    const r = await askToSign({ staffId, kind: to.kind, subject: to.subject || name, signerName: name, signerEmail: email, fields, expiresIn: '14 days' });
    await queueEmail('sign_request', email, { name, title: doc.title, link: signUrl(r.token) }, `sign:${r.id}`);
    return { ok: `Sent to ${name}. The link works for 14 days. You can also pass it on yourself; it is shown once:`, link: signUrl(r.token) };
  } catch (e) {
    if (e instanceof Error && e.message.startsWith('The agreement needs a value')) return { error: e.message.replace('The agreement', 'The document') };
    throw e;
  }
}
/** The signed PDF of one request with its name, or null. The database writes every opening in the audit log. */
export async function signedFile(write: <T>(name: string, p: Record<string, unknown>) => Promise<T>, id: string): Promise<{ body: Uint8Array; contentType: string; name: string } | null> {
  if (!/^[0-9a-f-]{36}$/.test(id)) return null;
  const r = await write<{ key: string; name: string } | null>('esign_file', { id }).catch(() => null), f = r ? await fileStore().get(r.key) : null;
  return f && r ? { ...f, name: r.name } : null;
}
export const readSignPage = (token: string) => signPage(esignDb, token);
export const sign = (token: string, facts: { signer_name: string }, i: SignInput) => completeSignature(esignDb, token, facts, i);

interface Cert { request_id: string; subject: string; status: string; signer_name: string; signer_email: string | null; fields: Record<string, string | number> & { _footer?: string }; content_sha256: string; opened_at: string | null;
  agreement: { kind: string; version: number; title: string; body: string };
  signature: { signed_at: string; method: string; signed_name: string; consent_text: string; ip: string | null; user_agent: string | null; evidence_sha256: string } | null }
const utc = (iso: string) => `${new Date(iso).toISOString().replace('T', ' ').slice(0, 19)} UTC`;
/** The signed copy: the text as signed, the signature, the certificate. The file names PiggyBank as its maker, so it is stamped
 *  before its hash is taken. The same signature always gives the same file, so a retry files nothing new. */
export async function signedCopy(job: PdfJob): Promise<string> {
  const { PDFDocument } = await import('pdf-lib');
  const c = await call<Cert | null>('sign_certificate', { p_request: job.ref });
  if (!c?.signature || c.status !== 'signed') throw new Error('This request has not been signed.');
  const { _footer, ...fields } = c.fields, s = c.signature, at = new Date(s.signed_at);
  const text = await prepareContent(c.agreement, fields, _footer);
  if (text.contentSha256 !== c.content_sha256) throw new Error('The stored text no longer matches what was signed: the signed copy was not made.');
  const base = await agreementPdf(text.blocks, { title: `${c.agreement.title}, signed`, createdAt: at, footer: _footer }, [{ party: 'Signed by', name: c.signer_name, signature: `Typed: ${s.signed_name}`, when: utc(s.signed_at) }]);
  const full = await appendCertificate(base, { document: `${c.agreement.title} (version ${c.agreement.version}), ${c.subject}`, contentSha256: c.content_sha256, at,
    signers: [{ name: c.signer_name, email: c.signer_email, method: s.method, signedAt: utc(s.signed_at), ip: null, userAgent: s.user_agent, consentText: s.consent_text, openedAt: c.opened_at ? utc(c.opened_at) : null, evidenceSha256: s.evidence_sha256 }] });
  const doc = await PDFDocument.load(full, { updateMetadata: false });
  doc.setCreator('PiggyBank'); doc.setProducer('PiggyBank'); doc.setAuthor('PiggyBank'); doc.setModificationDate(at);
  const pdf = await doc.save({ useObjectStreams: false }), sha = await sha256Hex(pdf), key = `documents/signed/${c.request_id}/${sha.slice(0, 16)}.pdf`;
  await fileStore().put(key, pdf, 'application/pdf');
  return call<string>('document_add', { p: { kind: `signed_${c.agreement.kind}`, subject: c.subject, storage_key: key, sha256: sha, bytes: pdf.length, content_type: 'application/pdf', filename: `${c.agreement.kind}-v${c.agreement.version}-signed.pdf`, sign_request_id: c.request_id } });
}
/** The tick: make the signed copies that are due. One failure is recorded on its job and tried again later. */
export async function makeSignedCopies(): Promise<number> {
  const r = await runPdfJobs(esignDb, { signed_copy: signedCopy });
  if (r.failed) throw new Error(`${r.failed} signed ${r.failed === 1 ? 'copy was' : 'copies were'} not made: ${r.errors[0]!.error}`);
  return r.done;
}
export const signUrl = (token: string) => `${ORIGIN}/sign/${token}`;
