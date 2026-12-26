import { Do, Head, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface R { id: string; topic: string; body: string; updated_at: string }
const P = '/admin/replies';
const Fields = ({ r }: { r?: R }) => { const k = r?.id ?? 'new'; return (<>
  <div className="field"><label className="label" htmlFor={`rt-${k}`}>Topic</label><input className="input" id={`rt-${k}`} name="topic" defaultValue={r?.topic} required minLength={2} maxLength={60} /></div>
  <div className="field"><label className="label" htmlFor={`rb-${k}`}>Text</label><textarea className="input" id={`rb-${k}`} name="body" defaultValue={r?.body} required minLength={2} maxLength={2000} rows={5} /></div></>); };
export default async function Page() {
  const rows = await read<R[]>('staff', 'saved_replies');
  return (<>
    <Head title="Saved replies" purpose="Ready answers for the inbox and cases." more="The team picks one, reads it, changes what it needs and sends it." >
      <p className="hint">{'{name}'} becomes the first name of the person and {'{case}'} the case number. Never ask for a card number, a PIN or a recovery phrase.</p></Head>
    <details className="fold" open={!rows.length}><summary>Add a reply</summary><div className="panel"><Do tier="admin" name="saved_reply_save" path={P} submit="Add reply" done="Added. It is in the inbox now." inline={false}><Fields /></Do></div></details>
    {rows.map((r) => <details className="panel" key={r.id}><summary><strong>{r.topic}</strong> <span className="hint">changed {when(r.updated_at)}</span></summary>
      <Do tier="admin" name="saved_reply_save" path={P} set={{ id: r.id }} submit="Save changes" done="Saved." inline={false}><Fields r={r} /></Do>
      <div className="acts"><Do tier="admin" name="saved_reply_save" path={P} set={{ id: r.id, remove: true }} submit="Remove" done="Removed." confirm="The team cannot pick this reply any more." /></div></details>)}
  </>);
}
