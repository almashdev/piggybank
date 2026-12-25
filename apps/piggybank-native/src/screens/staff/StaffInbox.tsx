import { useState } from 'react';
import { door } from '../../session';
import { cutLine, when } from '../../staff';
import { StaffList } from './kit';
import { useNav } from '../../nav';

interface Chat { chat_id: string; username: string | null; first_name: string | null; status: string; lead_id: string | null; last_in_at: string | null; unanswered: boolean; last_body: string | null }

export function StaffInbox() {
  const [show, setShow] = useState('open');
  const { push } = useNav();
  return (
    <StaffList title="Telegram inbox" purpose="Every chat with the bot. Chats waiting for a reply are first." topics={['inbox']} deps={[show]}
      load={() => door.read<Chat[]>('staff', 'inbox', { show })} empty="No chats yet. They appear when someone writes to the bot."
      filter={{ value: show, options: [['open', 'Open'], ['all', 'All']], onChange: setShow }}
      rows={(rows) => rows.map((c) => ({ id: c.chat_id, title: `${c.unanswered ? 'Waiting: ' : ''}${c.username ? `@${c.username}` : c.first_name || 'Telegram user'}`, detail: cutLine(c.last_body, 140),
        trailing: c.unanswered ? when(c.last_in_at) : c.status !== 'open' ? c.status : 'Answered', onPress: () => push('StaffInboxItem', { chat: c.chat_id }) }))} />
  );
}
