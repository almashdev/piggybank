import { H1, Note, P } from '../../ui/ui';
import { door } from '../../session';
import { when } from '../../staff';
import { pageName } from '../../desk';
import { Bubble, Page, ReplyForm, Section, Tap } from './kit';
import { Marks, PersonFold, useDesk, type From } from './desk';

interface T { chat: { id: string; status: string; ai: boolean; path: string | null; created_at: string; lead_id: string | null; contact_email?: string | null; contact_telegram?: string | null }; messages: Array<{ id: number; at: string; sender: 'visitor' | 'staff' | 'ai' | 'system'; body: string; by: string | null }> }
const WHO = { visitor: 'Visitor', staff: 'Team', ai: 'Assistant (automatic)', system: 'Shown to the visitor' };

// One website chat. Your reply appears in the visitor's chat window; after it the automatic assistant stops answering.
export function StaffChatItem({ id, from }: { id: string; from?: From }) {
  const desk = useDesk('chat', id, from), lead = desk.person?.lead;
  return (
    <Page<T | null> talk load={() => door.read<T | null>('staff', 'chat', { id })} topics={['chat']} empty={{ title: 'That chat was not found.' }}>
      {(t, reload) => !t ? <Note kind="bad">That chat was not found.</Note> : (<>
        <H1>{lead?.name ?? lead?.email ?? 'Website visitor'}</H1>
        <P quiet>{`Website chat, ${t.chat.status}${t.chat.ai ? ', the assistant is answering' : ''}. Started ${when(t.chat.created_at)} on ${pageName(t.chat.path, 'the site')}. After your first reply the automatic assistant stays out of this chat.`}</P>
        <PersonFold p={desk.person} at={desk.at} onDone={desk.reload} />
        {t.chat.contact_email ? <P>{`Left an email: ${t.chat.contact_email}. An answer they do not see here goes there by itself.`}</P> : null}
        {t.chat.contact_telegram ? <P>{`Telegram name: @${t.chat.contact_telegram}. Write to them there only if they asked for it.`}</P> : null}
        {t.messages.map((m) => <Bubble key={m.id} out={m.sender !== 'visitor'} body={m.body} meta={`${m.sender === 'staff' ? m.by ?? 'Team' : WHO[m.sender]} · ${when(m.at)}`} />)}
        <Section title="Reply"><ReplyForm who={lead?.name} name="chat_reply" set={{ id }} fields={[{ name: 'body', label: 'Reply', kind: 'long', required: true, max: 2000 }]} submit="Send reply" done="Sent." onDone={() => { reload(); void desk.reload(); }} next={desk.next} /></Section>
        <Marks p={desk.person} at={desk.at} seen={t.messages.at(-1)?.at} onDone={desk.reload} />
        {t.chat.status === 'open' ? <Tap title="Close chat" name="chat_close" set={{ id }} done="Closed." onDone={reload} /> : null}
      </>)}
    </Page>
  );
}
