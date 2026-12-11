import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { FEES } from '@/features/site/page-text';
import { ParaText } from '@/features/site/ParaText';
import { ownFacts } from '@/server/public';

const path = '/fees';
export const metadata = meta({ title: FEES.title, path, description: FEES.description });
const day = (iso: string) => new Date(`${iso.slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' });

export default async function Page() {
  const facts = await ownFacts();
  return (
    <Shell path={path} trail={[['Home', '/'], ['Fees and limits']]}>
      <div className="wrap narrow page">
        <p className="kicker">{FEES.kicker}</p><h1>{FEES.h1}</h1>
        <p className="lead">{FEES.lead}</p>
        {facts.length > 0
          ? <table className="facts"><tbody>{facts.map((f) => <tr key={f.label}><th scope="row">{f.label}</th><td>{f.value}<small>{f.source}, {day(f.as_of)}</small></td></tr>)}</tbody></table>
          : <div className="card"><h2>{FEES.emptyHeading}</h2><p>{FEES.emptyText}</p></div>}
        <h2 style={{ marginTop: 32 }}>{FEES.costsHeading}</h2>
        {FEES.costs.map((p, i) => <p key={i}><ParaText p={p} /></p>)}
        <TelegramButton from={path} label={FEES.cta} />
      </div>
    </Shell>
  );
}
