import { door } from '../../session';
import { Head, Page, Tiles, useGo } from './kit';

type D = Record<'live' | 'visitors_today' | 'bot_clicks_today' | 'leads_new' | 'leads_hot' | 'leads_unowned' | 'unanswered' | 'todos' | 'alerts_unseen' | 'owner_steps_open', number>;
const ZERO: D = { live: 0, visitors_today: 0, bot_clicks_today: 0, leads_new: 0, leads_hot: 0, leads_unowned: 0, unanswered: 0, todos: 0, alerts_unseen: 0, owner_steps_open: 0 };

// Today: what needs a person right now. The tiles update by themselves, like the site's.
export function Staff() {
  const go = useGo();
  return (
    <Page load={() => door.read<D>('staff', 'dashboard')} topics={['leads', 'inbox', 'todos', 'alerts', 'visitors']}>
      {(raw) => {
        const d = { ...ZERO, ...raw };
        return (<>
          <Head title="Today" purpose="What needs a person right now. Tiles update on their own." />
          <Tiles items={[
            { k: 'Telegram chats waiting for a reply', v: d.unanswered, warn: d.unanswered > 0, onPress: () => go('/staff/inbox') },
            { k: 'New leads without an owner', v: d.leads_unowned, warn: d.leads_unowned > 0, onPress: () => go('/staff/leads') },
            { k: 'Hot leads', v: d.leads_hot, onPress: () => go('/staff/leads') },
            { k: 'New leads', v: d.leads_new, onPress: () => go('/staff/leads?status=new') },
            { k: 'To-dos open', v: d.todos, onPress: () => go('/staff/todos') },
            { k: 'Alerts not seen', v: d.alerts_unseen, onPress: () => go('/staff/alerts') },
            { k: 'Visitors on the site now', v: d.live, onPress: () => go('/staff/visitors') },
            { k: 'Visitors today', v: d.visitors_today, onPress: () => go('/staff/visitors') },
            { k: 'Bot button clicks today', v: d.bot_clicks_today }
          ]} />
        </>);
      }}
    </Page>
  );
}
