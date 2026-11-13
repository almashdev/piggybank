import Link from 'next/link';
import { Shell, TelegramButton } from '@/components/site';
import { STEPS, meta } from '@/features/site/content';

const path = '/how-it-works';
export const metadata = meta({ title: 'How the PiggyBank card works', path, description: 'From the Telegram bot to your first payment: how to get the PiggyBank card, top it up with crypto and what to check before you send.' });

export default function Page() {
  return (
    <Shell path={path} trail={[['Home', '/'], ['How it works']]}>
      <div className="wrap narrow page">
        <p className="kicker">How it works</p><h1>From the bot to your first payment</h1>
        <p className="lead">Everything happens in one Telegram chat. Here is each step and what to check on the way.</p>
        {STEPS.map((x, i) => <section className="card" key={x.title} style={{ margin: '16px 0' }}><span className="step-n">{i + 1}</span><h2>{x.title}</h2><p>{x.body}</p></section>)}
        <h2>What to check before you send crypto</h2>
        <ul>
          <li>The coin and the network in your wallet match the ones the bot shows. A transfer on another network does not arrive.</li>
          <li>You copied the address from the bot this time, and its first and last characters match.</li>
          <li>You read the fee your wallet shows. That network fee is charged by the network, on top of anything on our <Link href="/fees">fees page</Link>.</li>
          <li>If the route is new to you, send a small amount first.</li>
        </ul>
        <p>See the <Link href="/spend">coins and networks</Link> the card accepts, or read the <Link href="/faq">common questions</Link>.</p>
        <TelegramButton from={path} />
      </div>
    </Shell>
  );
}
