import Link from 'next/link';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { LETTERS, REASONS, coinBySlug, indexableCoins } from '@/lib/seo-grid/crypto';

// The front door of the coin grid (REQ-080): the coins by first letter, so every coin page is two clicks from here.
const path = '/crypto';
export const metadata = meta({ title: 'Spend Crypto With a Card, by Coin', path, description: 'Pick the coin you hold to see how to plan a PiggyBank card top-up for it, with a page for each reason people want a crypto card.' });
const MAJOR = ['bitcoin', 'ethereum', 'tether', 'usd-coin', 'solana', 'binancecoin', 'ripple', 'dogecoin', 'tron', 'litecoin', 'the-open-network', 'dai'];
export default function Page() {
  return (
    <Shell path={path} trail={[['Home', '/'], ['Crypto']]}>
      <div className="wrap narrow page">
        <p className="kicker">Crypto</p><h1>Spend crypto with a card, by coin</h1>
        <p className="lead">Pick the coin you hold. Each page shows how to plan a top-up for one of {REASONS.length} reasons, from travel to monthly budgets. We cover {indexableCoins().length.toLocaleString('en-CA')} coins and tokens from the open token lists. Which coins actually top up the card is on the <Link href="/spend">coins and networks</Link> page.</p>
        <h2>Popular coins</h2>
        <ul className="chips">{MAJOR.map((s) => coinBySlug(s)).filter((c) => !!c).map((c) => <li key={c!.slug}><Link href={`/crypto/${c!.slug}`}>{c!.name}</Link></li>)}</ul>
        <h2 style={{ marginTop: 32 }}>Every coin, by first letter</h2>
        <ul className="chips">{LETTERS.map((l) => <li key={l}><Link href={`/crypto-list/${l}`}>{l === '0' ? '0 to 9' : l.toUpperCase()}</Link></li>)}</ul>
        <TelegramButton from={path} />
      </div>
    </Shell>
  );
}
