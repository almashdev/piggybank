import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { PlayForm } from '@/features/site/forms';
import { call } from '@/lib/db/repo';

const path = '/play';
interface Game { on: boolean; title: string; prizes: string[] }
const state = async (): Promise<Game> => { try { return await call<Game>('game_state'); } catch { return { on: false, title: '', prizes: [] }; } };

export async function generateMetadata() {
  const g = await state();
  return meta({ title: 'PiggyBank welcome prize game', path, noindex: !g.on, description: 'Play once for a PiggyBank welcome prize. Enter your email, spin, and get a prize code by email to use with our team in Telegram.' });
}
export default async function Page() {
  const g = await state();
  return (
    <Shell path={path} trail={[['Home', '/'], ['Prize game']]}>
      <div className="wrap narrow page">
        <p className="kicker">Prize game</p><h1>{g.on ? g.title : 'The prize game is closed right now'}</h1>
        {g.on ? <>
          <p className="lead">One play per person. Guess how many cookies are in the jar. Every guess wins one of the prizes below, and the code arrives by email.</p>
          <ul className="chips" aria-label="Prizes">{g.prizes.map((p) => <li key={p}><span className="badge">{p}</span></li>)}</ul>
          <div className="card" style={{ marginTop: 24 }}><PlayForm /></div>
          <p className="hint">The draw is made on our server and each prize has a fixed chance. We use your email to send the code and to reply if you write to us.</p>
        </> : <><p className="lead">Check back soon, or open the bot to get started today.</p><TelegramButton from={path} /></>}
      </div>
    </Shell>
  );
}
