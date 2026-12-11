import { ListScreen } from '../../load';
import { useNav } from '../../nav';

// The rest of the portal: one list, with search (pull down a little).
const ITEMS: Array<[string, string, string]> = [
  ['AccountRewards', 'Rewards', 'Your points and what they are worth'], ['AccountTopup', 'Top up', 'Add money to your card with crypto'], ['AccountCards', 'Cards', 'Freeze, limits, new cards, holiday pause'],
  ['AccountTier', 'Tier', 'Your tier and the others'], ['AccountReferral', 'Refer a friend', 'Your link, friends and the leaderboard'], ['AccountSecurity', 'Security', 'PIN, recovery codes, sessions'],
  ['AccountCases', 'Help and cases', 'Cases, disputes and evidence'], ['Support', 'Support', 'Message the team'], ['AccountBusiness', 'Business', 'For partner businesses'], ['Settings', 'Settings', 'Alerts, Face ID, email, password, Telegram']];
export function More() {
  const nav = useNav();
  return (
    <ListScreen
      load={async () => ({ ok: true as const, data: ITEMS })}
      rows={(d) => d.map(([name, title, detail]) => ({ id: name, title, detail, onPress: () => nav.push(name) }))}
      empty={{ title: 'Nothing here' }}
      actions={[{ id: 'support', label: 'Support' }, { id: 'topup', label: 'Top up' }, { id: 'cards', label: 'Cards' }]}
      onAction={(id) => nav.push(id === 'support' ? 'Support' : id === 'topup' ? 'AccountTopup' : 'AccountCards')} />
  );
}
