import { Head, Tiles } from '@/features/portal/ui';
import { read } from '@/lib/server/session';
import { settled } from '@/lib/settle';

type D = Record<'live' | 'visitors_today' | 'bot_clicks_today' | 'leads_new' | 'leads_hot' | 'leads_unowned' | 'unanswered' | 'todos' | 'alerts_unseen' | 'owner_steps_open', number>;
export default async function Page() {
  // one failed read leaves a note, not a broken page (release 46 port: per-section fallbacks)
  const r = await settled(read<D>('staff', 'dashboard'), 'dashboard');
  const d: D = r.value ?? { live: 0, visitors_today: 0, bot_clicks_today: 0, leads_new: 0, leads_hot: 0, leads_unowned: 0, unanswered: 0, todos: 0, alerts_unseen: 0, owner_steps_open: 0 };
  return (<>
    <Head title="Today" purpose="What needs a person right now. Tiles update on their own." topics={['leads', 'inbox', 'todos', 'alerts', 'visitors']} />
    {r.ok ? null : <p className="alert" role="alert">The counts could not load just now. Reload the page in a moment; the rest of the portal works.</p>}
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
