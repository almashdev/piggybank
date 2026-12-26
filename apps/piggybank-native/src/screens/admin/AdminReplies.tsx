import { when, type FieldDef } from '../../admin-form';
import { Act, Fold, Form, Page, Section, rd } from './kit';
import { P } from '../../ui/ui';

interface R { id: string; topic: string; body: string; updated_at: string }
const fields = (r?: R): FieldDef[] => [{ key: 'topic', label: 'Topic', required: true, init: r?.topic }, { key: 'body', label: 'Text', kind: 'long', required: true, init: r?.body }];

// Ready answers for the inbox and cases: the reply boxes of the Team portal offer them.
export function AdminReplies() {
  return <Page load={() => rd<R[]>('saved_replies', {}, 'staff')}
    blocks={(rows, reload) => [
      { id: 'intro', node: <Section title="Saved replies" hint="Ready answers for the inbox and cases. The team picks one, reads it, changes what it needs and sends it.">
        <P quiet>{'{name} becomes the first name of the person and {case} the case number. Never ask for a card number, a PIN or a recovery phrase.'}</P>
        {rows.length ? null : <P>No saved replies yet.</P>}
        <Fold title="Add a reply">{(close) => <Form fields={fields()} name="saved_reply_save" submit="Add reply" done="Added. It is in the inbox now." onDone={() => { close(); reload(); }} />}</Fold></Section> },
      ...rows.map((r) => ({ id: r.id, find: `${r.topic} ${r.body}`, node: (
        <Section title={r.topic} hint={`Changed ${when(r.updated_at)}`}>
          <P>{r.body}</P>
          <Fold title="Edit">{(close) => <Form fields={fields(r)} name="saved_reply_save" set={{ id: r.id }} submit="Save changes" reset={false} onDone={() => { close(); reload(); }} />}</Fold>
          <Act title="Remove" name="saved_reply_save" p={{ id: r.id, remove: true }} done="Removed." confirm="The team cannot pick this reply any more." onDone={reload} />
        </Section>) }))]} />;
}
