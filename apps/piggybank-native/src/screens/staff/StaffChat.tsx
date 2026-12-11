import { door } from '../../session';
import { when } from '../../staff';
import { useNav } from '../../nav';
import { StaffList } from './kit';

interface C { id: string; status: string; ai: boolean; path: string | null; created_at: string; last_in_at: string | null; owner: string | null; last: string | null; waiting: boolean }

export function StaffChat() {
  const { push } = useNav();
  return (
    <StaffList title="Website chat" purpose="Chats from the website, waiting ones first. Your reply appears in the visitor's chat window within seconds. Once a person replies, the automatic assistant stays out of that chat."
      topics={['chat']} load={() => door.read<C[]>('staff', 'chats')} empty="No website chats yet."
      rows={(rows) => rows.map((c) => ({ id: c.id, title: `${c.waiting ? 'Waiting: ' : ''}${c.last ? c.last.slice(0, 80) : 'Open chat'}`,
        detail: `${c.status}${c.ai ? ' · assistant answering' : ''}${c.owner ? ` · ${c.owner}` : ''}${c.path ? ` · ${c.path}` : ''}`, trailing: when(c.last_in_at), onPress: () => push('StaffChatItem', { id: c.id }) }))} />
  );
}
