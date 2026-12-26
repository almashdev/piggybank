import { ListScreen } from '../../load';
import { useNav } from '../../nav';
import { Dot } from '../../ui/ui';
import { useReadOnly } from '../../ui/readonly';
import type { IconName } from '../../icons';

// The rest of the portal in one list.
const ITEMS: Array<[string, IconName, string, string]> = [
  ['AccountCards', 'card', 'Cards', 'Freeze, limits, new cards, holiday pause'], ['AccountTopup', 'coin', 'Top up', 'Add money to your card with crypto'], ['AccountRewards', 'sparkle', 'Points', 'What you earned and how to use it'],
  ['AccountSpending', 'chart', 'Spending', 'Each month, by kind of shop'], ['AccountSubscriptions', 'refresh', 'Subscriptions', 'What repeats, and what is due'],
  ['AccountTier', 'star', 'Tier', 'Your tier and the others'], ['AccountReferral', 'gift', 'Refer a friend', 'Your link, friends and the leaderboard'], ['AccountSecurity', 'shield', 'Security', 'PIN, recovery codes, where you are signed in'],
  ['Settings', 'gear', 'Settings', 'Alerts, unlock, email, password, sign out'], ['Support', 'chat', 'Support', 'Messages and photos to the team'], ['AccountCases', 'receipt', 'Help', 'Quick answers, cases and disputes'], ['AccountBusiness', 'building', 'Business', 'For partner businesses'],
  ['AccountDelete', 'close', 'Delete account', 'What is erased and what stays'], ['Doors', 'key', 'Partner and team sign-in', 'Investors, referral partners and staff']];
export function More() {
  const nav = useNav(), ro = useReadOnly();
  return <ListScreen refresh={false} load={async () => ({ ok: true as const, data: ro ? ITEMS.filter(([n]) => n !== 'Doors') : ITEMS })} rows={(d) => d.map(([name, icon, title, detail]) => ({ id: name, title, detail, lead: <Dot icon={icon} />, onPress: () => nav.push(name) }))} empty={{ title: 'Nothing here' }} />;
}
