import Link from 'next/link';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';

const path = '/about';
export const metadata = meta({ title: 'About PiggyBank, the crypto card', path, description: 'Who runs PiggyBank, what the card does and does not do, how support works in Telegram and how we keep this website free of trackers.' });

export default function Page() {
  return (
    <Shell path={path} trail={[['Home', '/'], ['About']]}>
      <div className="wrap narrow page">
        <p className="kicker">About</p><h1>Spend the crypto you already hold</h1>
        <p className="lead">PiggyBank is a crypto card you top up with crypto and use wherever cards are accepted, run from one Telegram chat.</p>
        <h2>What the card does</h2>
        <p>You choose a coin and a network in the bot, send to the address it shows, and the balance lands on your card once the network confirms. Then you pay like any card. Your balance and your recent payments are in the bot whenever you want them. See <Link href="/how-it-works">how it works</Link> and the <Link href="/spend">coins and networks</Link> it takes.</p>
        <h2>What it does not do</h2>
        <p>PiggyBank is not an exchange, a wallet for holding savings or an investment product, and nothing here tells you what to buy, sell or hold. The card is provided by our card issuer, which keeps the card details; this website never sees a card number.</p>
        <h2>People, not just a bot</h2>
        <p>Every message in the Telegram bot lands in our team inbox and a person replies. Outside support hours the bot tells you so, and we answer when support opens.</p>
        <h2>Open about costs</h2>
        <p>Every fee is on the <Link href="/fees">fees and limits page</Link>, each line with its source and the date it was last checked. Network fees are charged by the network, on top.</p>
        <h2>A quiet website</h2>
        <p>This site runs no advertising trackers and counts visits on its own server. Read the <Link href="/legal/privacy">privacy notice</Link> and the <Link href="/faq">common questions</Link>, or <Link href="/contact">contact us</Link>.</p>
        <TelegramButton from={path} />
      </div>
    </Shell>
  );
}
