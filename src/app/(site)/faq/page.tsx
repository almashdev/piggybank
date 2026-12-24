import { Shell, TelegramButton, Faq } from '@/components/site';
import { FAQ, meta } from '@/features/site/content';

const path = '/faq';
export const metadata = meta({ title: 'PiggyBank card questions and answers', path, description: 'Plain answers about the PiggyBank crypto card: how to get it, which coins top it up, what it costs, what data we keep and how to reach a person.' });

export default function Page() {
  return (
    <Shell path={path} trail={[['Home', '/'], ['Questions']]} faq={FAQ}>
      <div className="wrap narrow page">
        <p className="kicker">Questions</p><h1>Questions, with plain answers</h1>
        <Faq items={FAQ} />
        <h2 style={{ marginTop: 32 }}>Something else?</h2><p>Ask in the bot. Our team replies, and you can ask for a person at any time.</p>
        <TelegramButton from={path} />
      </div>
    </Shell>
  );
}
