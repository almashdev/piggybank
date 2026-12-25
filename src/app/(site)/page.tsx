import Link from 'next/link';
import { Shell, TelegramButton, Faq } from '@/components/site';
import { FAQ, STEPS, meta } from '@/features/site/content';
import { LeadForm } from '@/features/site/forms';
import { ownFacts, publicSettings } from '@/server/public';

export const metadata = meta({ title: 'PiggyBank: the crypto card in Telegram', rawTitle: true, path: '/', description: 'PiggyBank is a crypto card you get and manage in Telegram. Top up with crypto, pay where cards are accepted, and talk to a person when you need help.' });

export default async function Home() {
  const [facts, s] = await Promise.all([ownFacts(), publicSettings()]);
  return (
    <Shell path="/" faq={FAQ.slice(0, 5)}>
      <section className="hero"><div className="wrap hero-grid">
        <div className="hero-copy">
        <svg className="hero-logo" viewBox="0 0 64 64" width="56" height="56" aria-hidden="true" focusable="false"><circle pathLength="1" cx="30" cy="34" r="17" /><circle pathLength="1" cx="46" cy="16" r="7" /><ellipse pathLength="1" cx="30" cy="40" rx="6" ry="4" /></svg>
          <p className="kicker">Crypto card</p>
          <h1>Spend your crypto. <em>Start in Telegram.</em></h1>
          <p className="lead">PiggyBank is a crypto card you get and manage in a Telegram chat. Top up with crypto, pay where cards are accepted, and reach a person in the same chat.</p>
          <div className="row"><TelegramButton from="/" /><Link className="btn" href="/how-it-works">See how it works</Link></div>
        </div>
        <div className="hero-visual" aria-hidden="true">
          <div className="pb-card"><span className="pb-card__chip" /><span className="pb-card__pig" /><span className="pb-card__name">PiggyBank</span></div>
          <div className="pb-chat">
            <p className="pb-msg pb-msg--me" style={{ '--i': 0 } as React.CSSProperties}>Get my card</p>
            <p className="pb-msg pb-msg--bot" style={{ '--i': 1 } as React.CSSProperties}>Your PiggyBank card is ready.</p>
            <p className="pb-msg pb-msg--me" style={{ '--i': 2 } as React.CSSProperties}>Top up with crypto</p>
            <p className="pb-msg pb-msg--bot" style={{ '--i': 3 } as React.CSSProperties}>Topped up. Pay where cards are accepted.</p>
            <p className="pb-msg pb-msg--person" style={{ '--i': 4 } as React.CSSProperties}><b>A person</b> is in this chat if you need one.</p>
          </div>
        </div>
      </div></section>

      <section className="section"><div className="wrap">
        <p className="kicker">How it works</p><h2>Three steps, all in one chat</h2>
        <div className="grid">{STEPS.map((x, i) => <div className="card reveal" key={x.title}><span className="step-n">{i + 1}</span><h3>{x.title}</h3><p>{x.body}</p></div>)}</div>
      </div></section>

      <section className="section"><div className="wrap">
        <p className="kicker">Why PiggyBank</p><h2>Built around the chat you already use</h2>
        <div className="grid">
          <div className="card reveal"><h3>Our team replies</h3><p>Every message in the bot lands in our team inbox. Simple questions may get an automated answer first, and you can ask for a person at any time. You are not left with a form and a ticket number.</p></div>
          <div className="card reveal"><h3>Fees with their sources</h3><p>Each fee and limit we publish names where the number comes from and when it was last checked.</p><p><Link href="/fees">Fees and limits</Link></p></div>
          <div className="card reveal"><h3>Little data on this site</h3><p>This website keeps an email if you leave one and a first-party visit count. Card details stay with the card issuer.</p><p><Link href="/legal/privacy">Privacy notice</Link></p></div>
        </div>
      </div></section>

      {facts.length > 0 && <section className="section"><div className="wrap narrow">
        <p className="kicker">Fees and limits</p><h2>The numbers, up front</h2>
        <table className="facts"><tbody>{facts.slice(0, 6).map((f) => <tr key={f.label}><th scope="row">{f.label}</th><td>{f.value}</td></tr>)}</tbody></table>
        <p><Link href="/fees">See the full schedule</Link></p>
      </div></section>}

      <section className="section"><div className="wrap narrow">
        <p className="kicker">Questions</p><h2>Before you start</h2>
        <Faq items={FAQ.slice(0, 5)} /><p><Link href="/faq">All questions</Link></p>
      </div></section>

      <section className="section"><div className="wrap grid">
        <div><p className="kicker">Get started</p><h2>Open the bot and say hello</h2><p className="lead">It takes one tap. The bot shows each step and a person is there when you need one.</p><TelegramButton from="/" />
          {s.games_on && <p style={{ marginTop: 16 }}><Link href="/play">{s.game_title || 'Play for a welcome prize'}</Link></p>}</div>
        <div className="card"><h3>Prefer email?</h3><p className="muted">Leave your address and a person will write back.</p><LeadForm form="home" path="/" /></div>
      </div></section>
    </Shell>
  );
}
