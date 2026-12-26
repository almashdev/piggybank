import { useBarActs } from '@almash/kit/native-app/bar';
import { ListScreen } from '../../load';
import { barAct } from '../../ui/PullActions';
import { Dot } from '../../ui/ui';
import { showGame } from '../../flags';
import { useNav } from '../../nav';
import type { IconName } from '../../icons';
import { LEARN_PATHS } from './LearnHub';
import { useOpen, useShell, useTelegram } from './store';

// The More tab: the site menu and footer as native rows, then the doors for partners and the team.
const ROWS: Array<[string, IconName, string, string]> = [['/about', 'building', 'About', 'What the card does and does not do, and how support works'], ['/compare', 'swap', 'Compare cards', 'PiggyBank beside other crypto cards'], ['/in', 'globe', 'Countries', 'The card by country, offered worldwide'], ['/reviews', 'star', 'Reviews', 'What cardholders with a paid order wrote'], ['/status', 'chart', 'Service status', 'Card payments, top-ups, the bot and the website, live'], ['/contact', 'phone', 'Contact', 'Telegram first, email second'], ['/careers', 'users', 'Careers', 'Open roles'], ['/search', 'search', 'Search', 'Find a page, a coin or a question'], ['/legal/privacy', 'shield', 'Privacy', 'What we collect and why'], ['/legal/terms', 'receipt', 'Terms', 'Terms of use for this site'], ['/legal/cancellation', 'swap', 'Cancellation', 'How to cancel and when money goes back'], ['/legal/cookies', 'eye', 'Cookies', 'The cookies this site sets']];
/** The pages the site has and this app does not list by hand yet, so a new page shows up without an app update. */
const KNOWN = new Set([...ROWS.map((r) => r[0]), ...LEARN_PATHS, '/', '/crypto', '/play', '/sign-in', '/account']);
export const morePages = (pages: Array<{ path: string; name: string; note: string }>) => pages.filter((p) => !KNOWN.has(p.path));
const BOT = { id: 'bot', label: 'Open the bot' };
export function MoreHub() {
  const open = useOpen();
  const nav = useNav();
  const bot = useTelegram('/');
  const s = useShell();
  useBarActs([barAct(BOT, bot)]);
  return <ListScreen load={async () => ({ ok: true as const, data: ROWS })} refresh={false} rows={(d) => [...d.map(([p, icon, title, detail]) => ({ id: p, title, detail, lead: <Dot icon={icon} />, onPress: () => open(p) })),
    { id: '/play', title: 'Games', detail: s?.games_on && showGame ? 'A welcome prize, and Right network' : 'Right network: learn it by playing', lead: <Dot icon="gift" />, onPress: () => open('/play') },
    ...morePages(s?.pages ?? []).map((p) => ({ id: p.path, title: p.name, detail: p.note, lead: <Dot icon="globe" />, onPress: () => open(p.path) })),
    { id: 'doors', title: 'Partner and team sign-in', detail: 'Investors, referral partners and staff', lead: <Dot icon="key" />, onPress: () => nav.push('Doors') }]} deps={[s?.games_on, s?.pages.length]} empty={{ title: 'Nothing here yet' }}
    actions={[BOT]} onAction={() => bot()} />;
}
