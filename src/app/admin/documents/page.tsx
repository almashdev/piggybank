import { Badge, Do, Head, Table, when } from '@/features/portal/ui';
import { SendDocument } from '@/features/portal/SendDocument';
import { read } from '@/lib/server/session';

interface A { kind: string; version: number; title: string; body: string; published_at: string }
interface Q { id: string; title: string; version: number; subject: string; name: string; email: string | null; status: string; at: string; opened_at: string | null; closed_at: string | null; expires_at: string; copy: boolean }
const P = '/admin/documents';
const Fields = ({ a }: { a?: A }) => { const k = a?.kind ?? 'new'; return (<>
  <div className="field"><label className="label" htmlFor={`dt-${k}`}>Title</label><input className="input" id={`dt-${k}`} name="title" defaultValue={a?.title} required minLength={3} maxLength={160} /></div>
  <div className="field"><label className="label" htmlFor={`db-${k}`}>Text</label><textarea className="input" id={`db-${k}`} name="body" defaultValue={a?.body} required minLength={20} maxLength={60000} rows={14} /></div></>); };
export default async function Page() {
  const d = await read<{ chain_ok: boolean; agreements: A[]; requests: Q[] }>('admin', 'esign');
  return (<>
    <Head title="Documents to sign" purpose="Write a document once, fill it in for one person, send it, and keep the signed PDF." more="The signed PDF comes with its certificate." >
      <p className="hint">{d.chain_ok ? 'Every signature on record is intact.' : 'A signature record does not match its proof. Open the audit log and tell the owner now.'}</p></Head>
    {d.agreements.length > 0 && <section className="panel"><h2>Send a document</h2><SendDocument docs={d.agreements} /></section>}
    <h2 className="h-sm">Sent</h2>
    <Table rows={d.requests} rowKey={(q) => q.id} empty="Nothing sent yet." cols={[{ label: 'Person', cell: (q) => <><strong>{q.name}</strong> <span className="hint">{q.email}</span></> }, { label: 'Document', cell: (q) => `${q.title}, version ${q.version}` }, { label: 'Status', cell: (q) => <Badge status={q.status} /> },
      { label: 'Sent', cell: (q) => when(q.at) }, { label: 'Opened', cell: (q) => (q.opened_at ? when(q.opened_at) : 'Not yet') },
      { label: 'Action', cell: (q) => (q.status === 'signed' ? (q.copy ? <a className="btn btn--sm" href={`/admin/documents/file/${q.id}`} download>Signed PDF</a> : <span className="hint">The PDF is ready within a minute</span>) : q.status === 'open' ? <Do tier="admin" name="esign_void" path={P} set={{ id: q.id }} submit="Withdraw" done="Withdrawn." confirm="The link stops working at once." /> : <span className="hint">Closed</span>) }]} />
    <h2 className="h-sm" style={{ marginTop: 32 }}>Documents</h2>
    <p className="hint"># makes a title, ## a heading, and a hyphen a list item. A field in double braces, like {'{{start_date}}'}, is asked for when you send it. {'{{name}}'}, {'{{email}}'} and {'{{date}}'} are filled in for you.</p>
    {d.agreements.map((a) => <details className="panel" key={a.kind}><summary><strong>{a.title}</strong> <span className="hint">version {a.version}, {when(a.published_at)}</span></summary><Do tier="admin" name="esign_publish" path={P} set={{ kind: a.kind }} submit="Publish a new version" done="Published. Documents already sent keep their own version." inline={false}><Fields a={a} /></Do></details>)}
    <details className="fold" open={!d.agreements.length}><summary>Write a new document</summary><div className="panel"><Do tier="admin" name="esign_publish" path={P} submit="Publish" done="Published. You can send it now." inline={false}><Fields /></Do></div></details>
  </>);
}
