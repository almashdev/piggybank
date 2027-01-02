import 'server-only';
import { fillKnown, findFields, shareOut, type DocRow, type DocView, type Field } from '@almash/kit/src/sign-docs/model.ts';
import { signWords, whoSees } from '@/features/documents/words';
import { call, dbMessage } from '@/lib/db/repo';
import type { Session } from '@/lib/server/session';
import { fileStore } from './files';
import { ApiRefusal, bad, obj, sentFile, str } from './mobile-core';
import { pdfLook, pdfPage } from './pdf-pages';
import { signDocs } from './sign-docs';

// PDFs to sign in the app (the site's /staff/documents). Every write goes through the same handlers as the website (sign-docs.ts). What
// the browser does with pdf.js, the server does here: it finds the places in the PDF and draws each page as a picture.
const ID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const gone = () => new ApiRefusal('not_found', 'That document was not found.', 404);
/** An answer of the website's handler, as this API says it. */
async function said(r: Response): Promise<Record<string, unknown>> {
  const j = obj(await r.json().catch(() => null));
  if (j.ok !== true) throw new ApiRefusal(r.status === 401 ? 'auth' : r.status === 404 ? 'not_found' : r.status === 400 ? 'bad_request' : 'refused', str(j.message, 300) || 'That did not save. Try again in a moment.', r.status);
  return j;
}
const ask = (body: BodyInit, type?: string) => new Request('http://app.invalid/', { method: 'POST', body, headers: { 'sec-fetch-site': 'none', ...(type ? { 'content-type': type } : {}) } });

/** The routes of POST /staff/documents; undefined: not one of them. */
export async function signDocsRoute(s: Session, what: string, body: Record<string, unknown>): Promise<unknown> {
  const read = <T>(name: string, p: Record<string, unknown>) => call<T>('door', { p_sid: s.sid, p_call: 'staff_read', p_name: name, p }).catch((e: unknown) => { throw new ApiRefusal('refused', dbMessage(e), 400); });
  const { party, find } = signWords(s.role), words = { party, find };
  if (what === '') return { rows: await read<DocRow[]>('sign_docs', { q: str(body.q, 60) }), words, sees: whoSees(s.role) };
  if (what === 'people') return { people: await read<unknown[]>('sign_people', { q: str(body.q, 60) }) };
  if (what === 'new') {
    const bytes = await sentFile(body, body.b64), form = new FormData();
    if (!bytes.length) throw bad('Pick a PDF to upload.');
    form.set('file', new File([bytes as Uint8Array<ArrayBuffer>], 'document.pdf', { type: 'application/pdf' })); form.set('title', str(body.title, 200)); form.set('signers', str(body.signers, 10_000));
    return { id: (await said(await signDocs.staffList(ask(form), s))).id };
  }
  const id = str(body.id, 40);
  if (!['open', 'page', 'act', 'file'].includes(what)) return undefined;
  if (!ID.test(id)) throw gone();
  if (what === 'act') return said(await signDocs.staffDoc(ask(JSON.stringify(obj(body.p)), 'application/json'), s, id));

  const file = async (kind: 'signed' | 'now'): Promise<{ body: Uint8Array; name: string }> => {
    const f = await read<{ key: string; name: string } | null>('sign_doc_file', { id, what: kind }), got = f ? await fileStore().get(f.key) : null;
    if (!f || !got) throw new ApiRefusal('not_found', 'This file is not available.', 404);
    return { body: got.body, name: f.name };
  };
  if (what === 'file') {
    // the website's download checks the file against its hash first
    const signed = body.signed === true, r = await signDocs.staffDoc(new Request(`http://app.invalid/${signed ? '?what=signed' : ''}`), s, id);
    if (!r.ok) throw new ApiRefusal('not_found', await r.text(), r.status);
    return { type: 'application/pdf', name: /filename="([^"]+)"/.exec(r.headers.get('content-disposition') ?? '')?.[1] ?? 'document.pdf', base64: Buffer.from(await r.arrayBuffer()).toString('base64') };
  }
  const doc = await read<DocView>('sign_doc', { id }), now = doc.filed ? 'signed' as const : 'now' as const;   // the signed copy once it is made, as on the website
  if (what === 'page') {
    const got = await pdfPage((await file(now)).body, Number(body.page)).catch((e) => { if (e instanceof ApiRefusal) throw e; console.error(`pdf page: ${(e as Error).name}`); return null; });
    if (!got) throw new ApiRefusal('not_found', 'This page could not be drawn. Open the PDF instead.', 404);
    return { type: 'image/jpeg', base64: Buffer.from(got).toString('base64') };
  }
  // open: the document, the shape of its pages, and the places found in a draft that has none yet (or when it is asked again)
  if (doc.files_gone) return { doc, words, shapes: [], found: null };
  const look = doc.state === 'draft' && (body.find === true || !doc.fields.length), { shapes, text } = await pdfLook((await file(now)).body, look).catch((e) => { if (e instanceof ApiRefusal) throw e; console.error(`pdf look: ${(e as Error).name}`); return { shapes: Array.from({ length: doc.pages }, () => 1.294), text: null }; });
  const first = doc.signers[0], known = doc.signers.find((x) => x.party_id && x.party_id === first?.party_id)?.known;
  const found: Field[] | null = look && text ? fillKnown(shareOut(findFields(text), doc.signers.length), { email: first?.email ?? '', phone: known?.phone, business: known?.business }) : null;
  return { doc, words, shapes, found };
}
