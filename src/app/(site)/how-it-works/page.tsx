import { Shell, TelegramButton } from '@/components/site';
import { STEPS, meta } from '@/features/site/content';
import { HOW } from '@/features/site/page-text';
import { ParaText } from '@/features/site/ParaText';

const path = '/how-it-works';
export const metadata = meta({ title: HOW.title, path, description: HOW.description });

export default function Page() {
  return (
    <Shell path={path} trail={[['Home', '/'], ['How it works']]}>
      <div className="wrap narrow page">
        <p className="kicker">{HOW.kicker}</p><h1>{HOW.h1}</h1>
        <p className="lead">{HOW.lead}</p>
        {STEPS.map((x, i) => <section className="card" key={x.title} style={{ margin: '16px 0' }}><span className="step-n">{i + 1}</span><h2>{x.title}</h2><p>{x.body}</p></section>)}
        <h2>{HOW.checkHeading}</h2>
        <ul>
          {HOW.checks.map((p, i) => <li key={i}><ParaText p={p} /></li>)}
        </ul>
        <p><ParaText p={HOW.outro} /></p>
        <TelegramButton from={path} />
      </div>
    </Shell>
  );
}
