import { ListScreen } from '../../load';
import { useOpen, useShell, useTelegram } from './store';

// The More tab: the site menu and footer as native rows (about, careers, legal, contact, status, reviews, search, countries, compare).
const ROWS = [['/about', 'About', 'What the card does and does not do, and how support works'], ['/compare', 'Compare cards', 'PiggyBank beside other crypto cards'], ['/in', 'Countries', 'The card by country, offered worldwide'], ['/reviews', 'Reviews', 'What cardholders with a paid order wrote'], ['/status', 'Service status', 'Card payments, top-ups, the bot and the website, live'], ['/contact', 'Contact', 'Telegram first, email second'], ['/careers', 'Careers', 'Open roles'], ['/search', 'Search', 'Find a page, a coin or a question'], ['/legal/privacy', 'Privacy', 'What we collect and why'], ['/legal/terms', 'Terms', 'Terms of use for this site'], ['/legal/cancellation', 'Cancellation', 'How to cancel and when money goes back'], ['/legal/cookies', 'Cookies', 'The cookies this site sets']] as const;
export function MoreHub() {
  const open = useOpen();
  const bot = useTelegram('/');
  const s = useShell();
  return <ListScreen load={async () => ({ ok: true as const, data: ROWS })} rows={(d) => [...d.map(([p, title, detail]) => ({ id: p, title, detail, onPress: () => open(p) })), ...(s?.games_on ? [{ id: '/play', title: s.game_title || 'Prize game', detail: 'A welcome prize when the game is open', onPress: () => open('/play') }] : [])]} deps={[s?.games_on]} empty={{ title: 'Nothing here yet' }}
    actions={[{ id: 'bot', label: 'Open the bot' }, { id: 'search', label: 'Search the site' }, { id: 'contact', label: 'Contact' }]} onAction={(id) => (id === 'bot' ? bot() : open(id === 'search' ? '/search' : '/contact'))} />;
}
