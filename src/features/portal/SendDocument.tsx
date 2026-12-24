'use client';
import { useState } from 'react';
import { ActionForm } from '@/components/client';
import { sendDocument } from '@/server/actions/team';
import { fieldsOf } from './doc-fields';

/** Choose a document, fill its fields, send the link. The fields come from the text itself. */
export function SendDocument({ docs }: { docs: Array<{ kind: string; title: string; body: string }> }) {
  const [kind, setKind] = useState(docs[0]!.kind), doc = docs.find((d) => d.kind === kind) ?? docs[0]!;
  return (<ActionForm action={sendDocument} submit="Send to sign">
    <div className="field"><label className="label" htmlFor="sd-kind">Document</label><select className="input" id="sd-kind" name="kind" value={kind} onChange={(e) => setKind(e.target.value)}>{docs.map((d) => <option key={d.kind} value={d.kind}>{d.title}</option>)}</select></div>
    <div className="field"><label className="label" htmlFor="sd-name">Full name of the person who signs</label><input className="input" id="sd-name" name="name" required minLength={2} maxLength={120} autoComplete="off" /></div>
    <div className="field"><label className="label" htmlFor="sd-email">Their email</label><input className="input" id="sd-email" name="email" type="email" required maxLength={200} autoComplete="off" /></div>
    {fieldsOf(doc.body).map((f) => <div className="field" key={`${kind}:${f}`}><label className="label" htmlFor={`sd-${f}`}>{f.charAt(0).toUpperCase() + f.slice(1).replace(/_/g, ' ')}</label><input className="input" id={`sd-${f}`} name={`f:${f}`} required maxLength={400} /></div>)}
  </ActionForm>);
}
