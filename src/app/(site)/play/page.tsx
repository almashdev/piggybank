import Link from 'next/link';
import { Shell, TelegramButton } from '@/components/site';
import { FreeGame } from '@/features/play/FreeGame';
import { playable } from '@/features/play/lanes';
import { meta } from '@/features/site/content';
import { PlayForm } from '@/features/site/forms';
import { call } from '@/lib/db/repo';
import { siteData } from '@/server/site-data';

const path = '/play';
export const dynamic = 'force-dynamic';
interface Game { on: boolean; title: string; prizes: string[] }
const state = async (): Promise<Game> => { try { return await call<Game>('game_state'); } catch { return { on: false, title: '', prizes: [] }; } };

export async function generateMetadata() {
  const g = await state();
  return meta({ title: 'PiggyBank games', path, noindex: !g.on, description: 'Guess the cookies in the glass pig for a welcome prize when the draw is open, and play Right network, a quick game about sending crypto to the right place.' });
}
export default async function Page() {
  const [g, d] = await Promise.all([state(), siteData()]), routes = (d?.assets ?? []).map((a) => ({ symbol: a.symbol, network: a.network, label: a.label })), free = playable(routes);
  return (
    <Shell path={path} trail={[['Home', '/'], ['Games']]}>
      <div className="wrap mid page">
        <h1>{g.on ? g.title : 'Right network'}</h1>
        {g.on && <div className="split split--top">
          <div><p className="lead">One play per person. Guess how many cookies are in the glass pig. Every guess wins one of these prizes, and the code arrives by email.</p>
            <ul className="ticks" aria-label="Prizes">{g.prizes.map((p) => <li key={p}>{p}</li>)}</ul>
            <p className="hint">The draw is made on our server and each prize has a fixed chance. We use your email to send the code and to reply if you write to us.</p></div>
          <div className="card"><PlayForm /></div></div>}
        {free && <section>{g.on && <h2>Right network</h2>}
          <p className={g.on ? undefined : 'lead'}>A free game, no prize and no email. It teaches the one mistake worth avoiding: <Link href="/guides/sent-on-the-wrong-network">sending on the wrong network</Link>.</p>
          <FreeGame routes={routes} /></section>}
        {!g.on && <p className="after">The prize draw is closed right now. Your card is in the bot either way.</p>}
        <TelegramButton from={path} label="Get the card" />
      </div>
    </Shell>
  );
}
