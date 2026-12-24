import { ListScreen } from '../../load';
import { Dot } from '../../ui/ui';
import { showGame } from '../../flags';
import { useNav } from '../../nav';
import type { IconName } from '../../icons';
import { useOpen, useShell, useTelegram } from './store';

// The More tab: the site menu and footer as native rows, then the doors for partners and the team.
const ROWS: Array<[string, IconName, string, string]> = [['/about', 'building', 'About', 'What the card does and does not do, and how support works'], ['/compare', 'swap', 'Compare cards', 'PiggyBank beside other crypto cards'], ['/in', 'globe', 'Countries', 'The card by country, offered worldwide'], ['/reviews', 'star', 'Reviews', 'What cardholders with a paid order wrote'], ['/status', 'chart', 'Service status', 'Card payments, top-ups, the bot and the website, live'], ['/contact', 'phone', 'Contact', 'Telegram first, email second'], ['/careers', 'users', 'Careers', 'Open roles'], ['/search', 'search', 'Search', 'Find a page, a coin or a question'], ['/legal/privacy', 'shield', 'Privacy', 'What we collect and why'], ['/legal/terms', 'receipt', 'Terms', 'Terms of use for this site'], ['/legal/cancellation', 'swap', 'Cancellation', 'How to cancel and when money goes back'], ['/legal/cookies', 'eye', 'Cookies', 'The cookies this site sets']];
export function MoreHub() {
  const open = useOpen();
  const nav = useNav();
  const bot = useTelegram('/');
  const s = useShell();
  return <ListScreen load={async () => ({ ok: true as const, data: ROWS })} refresh={false} rows={(d) => [...d.map(([p, icon, title, detail]) => ({ id: p, title, detail, lead: <Dot icon={icon} />, onPress: () => open(p) })),
    ...(s?.games_on && showGame ? [{ id: '/play', title: s.game_title || 'Prize game', detail: 'A welcome prize when the game is open', lead: <Dot icon="wheel" />, onPress: () => open('/play') }] : []),
    { id: 'doors', title: 'Partner and team sign-in', detail: 'Investors, referral partners and staff', lead: <Dot icon="key" />, onPress: () => nav.push('Doors') }]} deps={[s?.games_on]} empty={{ title: 'Nothing here yet' }}
    actions={[{ id: 'bot', label: 'Open the bot' }]} onAction={() => bot()} />;
}
