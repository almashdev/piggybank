import Link from 'next/link';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { ownFacts } from '@/server/public';

const path = '/fees';
export const metadata = meta({ title: 'PiggyBank card fees and limits', path, description: 'The PiggyBank card fee schedule and limits. Every line names its source and the date it was last checked, so you can verify it yourself.' });
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export default async function Page() {
  const facts = await ownFacts();
  return (
    <Shell path={path} trail={[['Home', '/'], ['Fees and limits']]}>
      <div className="wrap narrow page">
        <p className="kicker">Fees and limits</p><h1>What the card costs</h1>
        <p className="lead">Each line below names where the number comes from and when it was last checked.</p>
        {facts.length > 0
          ? <table className="facts"><tbody>{facts.map((f) => <tr key={f.label}><th scope="row">{f.label}</th><td>{f.value}<small>{f.source}, {day(f.as_of)}</small></td></tr>)}</tbody></table>
          : <div className="card"><h2>The schedule is being confirmed</h2><p>We publish a fee or a limit here only once the card issuer has confirmed it, with its source and date. Until then, ask in the Telegram bot and a person will give you today&apos;s numbers.</p></div>}
        <h2 style={{ marginTop: 32 }}>Two costs that are never ours</h2>
        <p>The network fee for a crypto transfer is charged by the network and shown by your wallet before you confirm. A merchant or cash machine may add its own charge. Neither appears in the table above.</p>
        <p>Top-up details differ by coin and network. See <Link href="/spend">coins and networks</Link>.</p>
        <TelegramButton from={path} label="Ask about fees in the bot" />
      </div>
    </Shell>
  );
}
