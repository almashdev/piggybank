import '@/styles/bot.css';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { Do, Head, when } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

interface Thread { chat: { chat_id: string; username: string | null; first_name: string | null; status: string; lead_id: string | null }; messages: Array<{ id: number; at: string; direction: 'in' | 'out'; body: string; auto: boolean; send_status: string | null; error: string | null; by: string | null; files?: Array<{ id: string; name: string; type: string }> | null }> }
export default async function Page({ params }: { params: Promise<{ chat: string }> }) {
  const { chat } = await params;
  if (!/^-?\d{1,20}$/.test(chat)) notFound();
  const t = await read<Thread | null>('staff', 'inbox_thread', { chat_id: chat });
  if (!t) notFound();
  const path = `/staff/inbox/${chat}`;
  return (<>
    <Head title={t.chat.username ? `@${t.chat.username}` : t.chat.first_name || 'Telegram user'} purpose="Your reply is sent by the bot into the same Telegram chat." topics={['inbox']}>
      <p>{t.chat.lead_id && <Link href={`/staff/leads/${t.chat.lead_id}`}>Open the lead</Link>} · status {t.chat.status}</p>
    </Head>
    <div aria-label="Messages" role="log">{t.messages.map((m) => (
      <p key={m.id} className={`bubble${m.direction === 'out' ? ' bubble--out' : ''}`}>{m.body}
        {!!m.files?.length && <span className="bubble-files">{m.files.map((f) => <a key={f.id} href={`/staff/inbox/file/${f.id}`} download>{f.type === 'application/pdf' ? 'Open the PDF' : 'Open the photo'}{f.name === 'photo' ? '' : `: ${f.name}`}</a>)}</span>}
        <small>{m.direction === 'in' ? 'Them' : m.auto ? 'Bot' : m.by ?? 'Team'} · {when(m.at)}{m.direction === 'out' && m.send_status !== 'sent' ? ` · ${m.send_status}${m.error ? `: ${m.error}` : ''}` : ''}</small></p>))}</div>
    {t.chat.status !== 'blocked' && <div className="panel"><h2>Reply</h2>
      <Do name="inbox_reply" path={path} set={{ chat_id: chat }} submit="Send in Telegram" done="Sent to the bot." inline={false}><textarea className="input" name="body" aria-label="Reply" required maxLength={4096} /></Do></div>}
    <div className="row">
      {t.chat.status === 'open' ? <Do name="inbox_set_status" path={path} set={{ chat_id: chat, status: 'closed' }} submit="Close chat" /> : <Do name="inbox_set_status" path={path} set={{ chat_id: chat, status: 'open' }} submit="Reopen" />}
      {t.chat.status !== 'blocked' && <Do name="inbox_set_status" path={path} set={{ chat_id: chat, status: 'blocked' }} submit="Block" />}
    </div>
  </>);
}
