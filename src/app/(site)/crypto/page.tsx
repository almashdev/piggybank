import Link from 'next/link';
import { CoinDot } from '@/components/coin';
import { CoinFinder } from '@/components/coin-finder';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { LETTERS, MAJOR, coinBySlug, indexableCoins } from '@/lib/seo-grid/crypto';

// The front door of the coin grid (REQ-080): a finder, the coins people hold most, and every other coin by first letter.
const path = '/crypto';
export const metadata = meta({ title: 'Spend Crypto With a Card, by Coin', path, description: 'Pick the coin you hold to see whether it tops up the PiggyBank card today, what to swap it into if not, and how to plan the amount.' });
export default function Page() {
  return (
    <Shell path={path} trail={[['Home', '/'], ['Find your coin']]}>
      <div className="wrap narrow page">
        <h1>Can I spend my coin?</h1>
        <p className="lead">Look it up. Each page says whether the coin tops up the card today, and what to do if it does not. We list {indexableCoins().length.toLocaleString('en-US')} coins and tokens.</p>
        <CoinFinder />
        <h2>The ones most people hold</h2>
        <ul className="majors">{MAJOR.map((s) => coinBySlug(s)).filter((c) => !!c).map((c) => <li key={c!.slug}><Link href={`/crypto/${c!.slug}`}><CoinDot symbol={c!.symbol} />{c!.name}</Link></li>)}</ul>
        <h2>Every coin, by first letter</h2>
        <ul className="letters">{LETTERS.map((l) => <li key={l}><Link href={`/crypto-list/${l}`} aria-label={`Coins starting with ${l === '0' ? 'a number' : l.toUpperCase()}`}>{l === '0' ? '0-9' : l.toUpperCase()}</Link></li>)}</ul>
        <p>The full list of coins and networks that top up the card is on <Link href="/spend">coins and networks</Link>.</p>
        <TelegramButton from={path} />
      </div>
    </Shell>
  );
}
