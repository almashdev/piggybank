import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Do, Head, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface T { chat: { id: string; status: string; ai: boolean; path: string | null; created_at: string; lead_id: string | null }; messages: Array<{ id: number; at: string; sender: 'visitor' | 'staff' | 'ai' | 'system'; body: string; by: string | null }> }
const WHO = { visitor: 'Visitor', staff: 'Team', ai: 'Assistant (automatic)', system: 'Shown to the visitor' };
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^[0-9a-f-]{36}$/.test(id)) notFound();
  const t = await read<T | null>('staff', 'chat', { id });
  if (!t) notFound();
  const path = `/staff/chat/${id}`;
  return (<>
    <Head title="Website chat" purpose="Your reply appears in the visitor's chat window. After your first reply the automatic assistant no longer answers in this chat." topics={['chat']}>
      <p>Started {when(t.chat.created_at)} on {t.chat.path ?? 'the site'} · status {t.chat.status}{t.chat.ai ? ' · the assistant is answering' : ''}{t.chat.lead_id ? <> · <Link href={`/staff/leads/${t.chat.lead_id}`}>their lead</Link></> : null}</p></Head>
    <div role="log" aria-label="Messages">{t.messages.map((m) => <p key={m.id} className={`bubble${m.sender === 'visitor' ? '' : ' bubble--out'}`}>{m.body}<small>{m.sender === 'staff' ? m.by ?? 'Team' : WHO[m.sender]} · {when(m.at)}</small></p>)}</div>
    <div className="panel"><h2>Reply</h2><Do name="chat_reply" path={path} set={{ id }} submit="Send reply" done="Sent." inline={false}><textarea className="input" name="body" aria-label="Reply" required maxLength={2000} /></Do></div>
    {t.chat.status === 'open' && <Do name="chat_close" path={path} set={{ id }} submit="Close chat" done="Closed." />}
  </>);
}
