import { H1, Note, P } from '../../ui/ui';
import { door } from '../../session';
import { when } from '../../staff';
import { FileLink } from './files';
import { Bubble, Page, ReplyForm, Section, Tap } from './kit';
import { Marks, PersonFold, useDesk, type From } from './desk';

interface Thread { chat: { chat_id: string; username: string | null; first_name: string | null; status: string; lead_id: string | null }; messages: Array<{ id: number; at: string; direction: 'in' | 'out'; body: string; auto: boolean; send_status: string | null; error: string | null; by: string | null; files?: Array<{ id: string; name: string; type: string }> | null }> }

// One Telegram chat. Your reply is sent by the bot into the same chat, at once.
export function StaffInboxItem({ chat, from }: { chat: string; from?: From }) {
  const desk = useDesk('telegram', chat, from);
  return (
    <Page<Thread | null> talk load={() => door.read<Thread | null>('staff', 'inbox_thread', { chat_id: chat })} topics={['inbox']} empty={{ title: 'That chat was not found.' }}>
      {(t, reload) => !t ? <Note kind="bad">That chat was not found.</Note> : (<>
        <H1>{t.chat.username ? `@${t.chat.username}` : t.chat.first_name || 'Telegram user'}</H1>
        <P quiet>Telegram, {t.chat.status}. Your reply is sent by the bot into the same chat.</P>
        <PersonFold p={desk.person} at={desk.at} onDone={desk.reload} />
        {t.messages.map((m) => <Bubble key={m.id} out={m.direction === 'out'} body={m.body}
          meta={`${m.direction === 'in' ? 'Them' : m.auto ? 'Bot' : m.by ?? 'Team'} · ${when(m.at)}${m.direction === 'out' && m.send_status !== 'sent' ? ` · ${m.send_status}${m.error ? `: ${m.error}` : ''}` : ''}`}>{m.files?.map((f) => <FileLink key={f.id} kind="sent" id={f.id} title={`${f.type === 'application/pdf' ? 'Open the PDF' : 'Open the photo'}${f.name === 'photo' ? '' : `: ${f.name}`}`} />)}</Bubble>)}
        {t.chat.status !== 'blocked' ? <Section title="Reply"><ReplyForm who={t.chat.first_name} via="act" name="inbox_reply" set={{ chat_id: chat }} fields={[{ name: 'body', label: 'Reply', kind: 'long', required: true, max: 4096 }]} submit="Send in Telegram" done="Sent." onDone={() => { reload(); void desk.reload(); }} next={desk.next} /></Section> : null}
        <Marks p={desk.person} at={desk.at} seen={t.messages.at(-1)?.at} onDone={desk.reload} />
        {t.chat.status === 'open' ? <Tap title="Close chat" name="inbox_set_status" set={{ chat_id: chat, status: 'closed' }} done="Closed." onDone={reload} /> : <Tap title="Reopen" name="inbox_set_status" set={{ chat_id: chat, status: 'open' }} done="Open again." onDone={reload} />}
        {t.chat.status !== 'blocked' ? <Tap title="Block this chat" name="inbox_set_status" set={{ chat_id: chat, status: 'blocked' }} done="Blocked." confirm="The bot stops answering this person and nobody can write to them until you reopen the chat." onDone={reload} /> : null}
      </>)}
    </Page>
  );
}
