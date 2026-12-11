import { ListScreen } from '../../load';
import { useOpen, useTelegram } from './store';

// The Learn tab: the pages that teach (guide, questions, how it works, fees), with the site's one-line note for each.
const ROWS = [['/guide', 'Cardholder guide', 'Get the card, top it up and get help, step by step'], ['/faq', 'Questions', 'Common questions with plain answers'], ['/how-it-works', 'How it works', 'From the Telegram bot to your first payment'], ['/fees', 'Fees and limits', 'The published fee schedule'], ['/transparency', 'Transparency', 'Fees, custody, account actions and support times, in numbers'], ['/spend', 'Coins and networks', 'Which coins and networks top up the card']] as const;
export function LearnHub() {
  const open = useOpen();
  const bot = useTelegram('/');
  return <ListScreen load={async () => ({ ok: true as const, data: ROWS })} rows={(d) => d.map(([p, title, detail]) => ({ id: p, title, detail, onPress: () => open(p) }))} empty={{ title: 'Nothing here yet' }}
    actions={[{ id: 'bot', label: 'Open the bot' }, { id: 'search', label: 'Search the site' }]} onAction={(id) => (id === 'bot' ? bot() : open('/search'))} />;
}
