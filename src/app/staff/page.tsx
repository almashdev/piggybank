import { Head, Tiles } from '@/features/portal/ui';
import { read } from '@/lib/server/session';

type D = Record<'live' | 'visitors_today' | 'bot_clicks_today' | 'leads_new' | 'leads_hot' | 'leads_unowned' | 'unanswered' | 'todos' | 'alerts_unseen' | 'owner_steps_open', number>;
export default async function Page() {
  const d = await read<D>('staff', 'dashboard');
  return (<>
    <Head title="Today" purpose="What needs a person right now. Tiles update on their own." topics={['leads', 'inbox', 'todos', 'alerts', 'visitors']} />
    <Tiles items={[
      { k: 'Telegram chats waiting for a reply', v: d.unanswered, href: '/staff/inbox', warn: d.unanswered > 0 },
      { k: 'New leads without an owner', v: d.leads_unowned, href: '/staff/leads', warn: d.leads_unowned > 0 },
      { k: 'Hot leads', v: d.leads_hot, href: '/staff/leads' }, { k: 'New leads', v: d.leads_new, href: '/staff/leads?status=new' },
      { k: 'To-dos open', v: d.todos, href: '/staff/todos' }, { k: 'Alerts not seen', v: d.alerts_unseen, href: '/staff/alerts' },
      { k: 'Visitors on the site now', v: d.live, href: '/staff/visitors' }, { k: 'Visitors today', v: d.visitors_today, href: '/staff/visitors' },
      { k: 'Bot button clicks today', v: d.bot_clicks_today }
    ]} />
  </>);
}
