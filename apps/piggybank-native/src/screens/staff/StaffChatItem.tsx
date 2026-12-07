import { Button, H1, Note, P } from '@almash/kit/native-app/ui';
import { door } from '../../session';
import { when } from '../../staff';
import { Bubble, DoForm, Page, Section, Tap, useGo } from './kit';

interface T { chat: { id: string; status: string; ai: boolean; path: string | null; created_at: string; lead_id: string | null }; messages: Array<{ id: number; at: string; sender: 'visitor' | 'staff' | 'ai' | 'system'; body: string; by: string | null }> }
const WHO = { visitor: 'Visitor', staff: 'Team', ai: 'Assistant (automatic)', system: 'Shown to the visitor' };

// One website chat. Your reply appears in the visitor's chat window; after it the automatic assistant stops answering.
export function StaffChatItem({ id }: { id: string }) {
  const go = useGo();
  return (
    <Page<T | null> load={() => door.read<T | null>('staff', 'chat', { id })} topics={['chat']} empty={{ title: 'That chat was not found.' }}>
      {(t, reload) => !t ? <Note kind="bad">That chat was not found.</Note> : (<>
        <H1>Website chat</H1>
        <P quiet>{`Started ${when(t.chat.created_at)} on ${t.chat.path ?? 'the site'} · status ${t.chat.status}${t.chat.ai ? ' · the assistant is answering' : ''}. Your reply appears in the visitor's chat window. After your first reply the automatic assistant no longer answers in this chat.`}</P>
        {t.chat.lead_id ? <Button title="Open their lead" kind="quiet" onPress={() => go(`/staff/leads/${t.chat.lead_id}`)} /> : null}
        {t.messages.map((m) => <Bubble key={m.id} out={m.sender !== 'visitor'} body={m.body} meta={`${m.sender === 'staff' ? m.by ?? 'Team' : WHO[m.sender]} · ${when(m.at)}`} />)}
        <Section title="Reply"><DoForm name="chat_reply" set={{ id }} fields={[{ name: 'body', label: 'Reply', kind: 'long', required: true, max: 2000 }]} submit="Send reply" done="Sent." onDone={reload} /></Section>
        {t.chat.status === 'open' ? <Tap title="Close chat" name="chat_close" set={{ id }} done="Closed." onDone={reload} /> : null}
      </>)}
    </Page>
  );
}
