import { Fragment } from 'react';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { ABOUT } from '@/features/site/page-text';
import { ParaText } from '@/features/site/ParaText';

const path = '/about';
export const metadata = meta({ title: ABOUT.title, path, description: ABOUT.description });

export default function Page() {
  return (
    <Shell path={path} trail={[['Home', '/'], ['About']]}>
      <div className="wrap narrow page">
        <p className="kicker">{ABOUT.kicker}</p><h1>{ABOUT.h1}</h1>
        <p className="lead">{ABOUT.lead}</p>
        {ABOUT.sections.map((s) => <Fragment key={s.h2}><h2>{s.h2}</h2>{s.paras.map((p, i) => <p key={i}><ParaText p={p} /></p>)}</Fragment>)}
        <TelegramButton from={path} />
      </div>
    </Shell>
  );
}
