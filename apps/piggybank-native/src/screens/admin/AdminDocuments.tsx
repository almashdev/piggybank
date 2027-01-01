import { stop } from '@almash/kit/time';
import { useState } from 'react';
import { Note, P } from '../../ui/ui';
import { PickField } from '../../ui/pickers';
import { adminApi } from '../../admin-api';
import { label, when, type FieldDef } from '../../admin-form';
import { FileLink } from '../staff/files';
import { Act, Fold, Form, Once, Page, Section, Status } from './kit';

// Documents to sign (the site's /admin/documents): write a document once, fill it in for one person, send it, and keep the signed PDF.
// The server names the fields each text asks for, makes the private link and sends the email (src/server/esign.ts).
interface A { kind: string; version: number; title: string; body: string; published_at: string; fields: string[] }
interface Q { id: string; title: string; version: number; name: string; email: string | null; status: string; at: string; opened_at: string | null; copy: boolean }
interface D { chain_ok: boolean; agreements: A[]; requests: Q[] }
const text = (a?: A): FieldDef[] => [{ key: 'title', label: 'Title', init: a?.title, required: true }, { key: 'body', label: 'Text', kind: 'long', init: a?.body, required: true }];
const HOW = '# makes a title, ## a heading, and a hyphen a list item. A field in double braces, like {{start_date}}, is asked for when you send it. {{name}}, {{email}} and {{date}} are filled in for you.';

/** Choose a document, fill its fields, send the link. */
function Send({ docs, onSent }: { docs: A[]; onSent: (d: { message: string; link: string }) => void }) {
  const [kind, setKind] = useState(docs[0]!.kind), doc = docs.find((d) => d.kind === kind) ?? docs[0]!;
  const fields: FieldDef[] = [{ key: 'name', label: 'Full name of the person who signs', required: true }, { key: 'email', label: 'Their email', kind: 'email', required: true }, ...doc.fields.map((f): FieldDef => ({ key: `f:${f}`, label: label(f), required: true }))];
  return <>
    <PickField label="Document" value={doc.kind} options={docs.map((d) => [d.kind, d.title])} onChange={setKind} />
    <Form fields={fields} submit="Send to sign" done="Sent. The link is at the top of this page." onDone={(d) => onSent(d as { message: string; link: string })}
      call={(p) => adminApi.post('/admin/documents/send', { kind: doc.kind, name: p.name, email: p.email, fields: Object.fromEntries(doc.fields.map((f) => [f, p[`f:${f}`]])) })} />
  </>;
}
export function AdminDocuments() {
  const [sent, setSent] = useState<{ message: string; link: string } | null>(null);
  return <Page load={() => adminApi.post<D>('/admin/documents')}
    create={{ title: 'Write a new document', render: (close) => <><P quiet>{HOW}</P><Form fields={text()} name="esign_publish" submit="Publish" done="Published. You can send it now." onDone={close} /></> }}
    blocks={(d, reload) => [
      { id: 'intro', node: <Section title="Documents to sign" hint="Write a document once, fill it in for one person, send it, and keep the signed PDF. The signed PDF comes with its certificate.">
        {d.chain_ok ? <P quiet>Every signature on record is intact.</P> : <Note kind="bad">A signature record does not match its proof. Open the audit log and tell the owner now.</Note>}
        {sent ? <Once say={sent.message} text={sent.link} share="Share the link" /> : null}</Section> },
      ...(d.agreements.length ? [{ id: 'send', node: <Section title="Send a document"><Send docs={d.agreements} onSent={(r) => { setSent(r); void reload(); }} /></Section> }] : []),
      { id: 'sent', node: <Section title="Sent" hint={d.requests.length ? undefined : 'Nothing sent yet.'} /> },
      ...d.requests.map((q) => ({ id: q.id, find: `${q.name} ${q.email ?? ''} ${q.title} ${q.status}`, node: (
        <Section title={q.name} hint={`${q.email ? `${q.email}. ` : ''}${q.title}, version ${q.version}. Sent ${stop(when(q.at))} ${q.opened_at ? `Opened ${when(q.opened_at)}` : 'Not opened yet'}`}>
          <Status s={q.status} />
          {q.status === 'signed' ? (q.copy ? <FileLink title="Signed PDF" load={() => adminApi.post('/admin/documents/file', { id: q.id })} /> : <P quiet>The PDF is ready within a minute.</P>)
            : q.status === 'open' ? <Act title="Withdraw" name="esign_void" p={{ id: q.id }} done="Withdrawn." confirm="The link stops working at once." onDone={reload} /> : null}
        </Section>) })),
      { id: 'docs', node: <Section title="Documents" hint={d.agreements.length ? HOW : 'No documents yet. Write the first one with the button at the top.'} /> },
      ...d.agreements.map((a) => ({ id: `d-${a.kind}`, find: a.title, node: (
        <Section title={a.title} hint={`Version ${a.version}, ${when(a.published_at)}`}>
          <Fold title="Read or change the text">{() => <Form fields={text(a)} name="esign_publish" set={{ kind: a.kind }} submit="Publish a new version" done="Published. Documents already sent keep their own version." reset={false} onDone={reload} />}</Fold>
        </Section>) }))]} />;
}
