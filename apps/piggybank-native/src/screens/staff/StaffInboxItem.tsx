import { Button, H1, Note, P } from '../../ui/ui';
import { door } from '../../session';
import { when } from '../../staff';
import { FileLink } from './files';
import { Bubble, DoForm, Page, Section, Tap, useGo } from './kit';

interface Thread { chat: { chat_id: string; username: string | null; first_name: string | null; status: string; lead_id: string | null }; messages: Array<{ id: number; at: string; direction: 'in' | 'out'; body: string; auto: boolean; send_status: string | null; error: string | null; by: string | null; files?: Array<{ id: string; name: string; type: string }> | null }> }

// One Telegram chat. Your reply is sent by the bot into the same chat, at once.
export function StaffInboxItem({ chat }: { chat: string }) {
  const go = useGo();
  return (
    <Page<Thread | null> talk load={() => door.read<Thread | null>('staff', 'inbox_thread', { chat_id: chat })} topics={['inbox']} empty={{ title: 'That chat was not found.' }}>
      {(t, reload) => !t ? <Note kind="bad">That chat was not found.</Note> : (<>
        <H1>{t.chat.username ? `@${t.chat.username}` : t.chat.first_name || 'Telegram user'}</H1>
        <P quiet>Your reply is sent by the bot into the same Telegram chat. Status {t.chat.status}.</P>
        {t.chat.lead_id ? <Button title="Open the lead" kind="quiet" onPress={() => go(`/staff/leads/${t.chat.lead_id}`)} /> : null}
        {t.messages.map((m) => <Bubble key={m.id} out={m.direction === 'out'} body={m.body}
          meta={`${m.direction === 'in' ? 'Them' : m.auto ? 'Bot' : m.by ?? 'Team'} · ${when(m.at)}${m.direction === 'out' && m.send_status !== 'sent' ? ` · ${m.send_status}${m.error ? `: ${m.error}` : ''}` : ''}`}>{m.files?.map((f) => <FileLink key={f.id} kind="sent" id={f.id} title={`${f.type === 'application/pdf' ? 'Open the PDF' : 'Open the photo'}${f.name === 'photo' ? '' : `: ${f.name}`}`} />)}</Bubble>)}
        {t.chat.status !== 'blocked' ? <Section title="Reply"><DoForm via="act" name="inbox_reply" set={{ chat_id: chat }} fields={[{ name: 'body', label: 'Reply', kind: 'long', required: true, max: 4096 }]} submit="Send in Telegram" done="Sent to the bot." onDone={reload} /></Section> : null}
        {t.chat.status === 'open' ? <Tap title="Close chat" name="inbox_set_status" set={{ chat_id: chat, status: 'closed' }} done="Closed." onDone={reload} /> : <Tap title="Reopen" name="inbox_set_status" set={{ chat_id: chat, status: 'open' }} done="Reopened." onDone={reload} />}
        {t.chat.status !== 'blocked' ? <Tap title="Block" name="inbox_set_status" set={{ chat_id: chat, status: 'blocked' }} done="Blocked." confirm="This person will not be able to write to the bot." onDone={reload} /> : null}
      </>)}
    </Page>
  );
}
