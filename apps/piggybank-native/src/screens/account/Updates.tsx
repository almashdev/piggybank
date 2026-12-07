import { ListScreen } from '../../load';
import { api } from '../../session';
import { useNav } from '../../nav';
import { screenFor, at } from '../../account';

// Everything we sent you about your card, concierge orders and support, newest first. Opening the list marks them read.
// A tap opens the matching screen in the app.
export function Updates() {
  const nav = useNav();
  return (
    <ListScreen
      load={() => api.updates(true)}
      rows={(d) => d.rows.map((r) => ({ id: r.id, title: `${r.read ? '' : 'New · '}${r.title}`, detail: `${r.body}\n${at(r.at)}`, onPress: () => { const s = screenFor(r.link); if (s) nav.push(s.name, s.params); } }))}
      empty={{ title: 'All caught up', body: 'Card news, concierge orders and support replies show here as they happen.' }}
      actions={[{ id: 'settings', label: 'Alerts' }, { id: 'support', label: 'Support' }]}
      onAction={(id) => nav.push(id === 'settings' ? 'Settings' : 'Support')} />
  );
}
