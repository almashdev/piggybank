import Link from 'next/link';
import { Shell } from '@/components/site';
import { STEPS, meta } from '@/features/site/content';
import { HOW } from '@/features/site/page-text';
import { ParaText } from '@/features/site/ParaText';
import { Band, StillCard, Steps, Top } from '@/features/site/Parts';
import { ControlsDemo } from '@/features/site/ControlsDemo';
import { howToNode } from '@/features/site/schema';
import { siteData } from '@/server/site-data';

const path = '/how-it-works';
export const metadata = meta({ title: HOW.title, path, description: HOW.description });

export default async function Page() {
  const d = await siteData(), first = d?.tiers[0];
  return (
    <Shell path={path} trail={[['Home', '/'], ['How it works']]} ld={[howToNode(HOW.title, STEPS)]} wide>
      <Top h1={HOW.h1} lead={HOW.lead} from={path} cta="Open the bot">{first && <StillCard tier={first.key} name={first.name} />}</Top>
      <Band title="Three steps"><Steps items={STEPS} /></Band>
      <section className="band"><div className="wrap split split--top"><div className="sec-head"><h2>{HOW.checkHeading}</h2><p><ParaText p={HOW.outro} /></p></div>
        <ul className="ticks">{HOW.checks.map((p, i) => <li key={i}><ParaText p={p} /></li>)}</ul></div></section>
      <section className="band"><div className="wrap split"><div className="sec-head"><h2>After that, it is yours to run</h2><p>Freeze the card, set limits, turn cash machines or online payments off, and open more virtual cards when you need them. Try the switches here; the real ones are in the bot and in your account.</p><p><Link href="/guide">Read the cardholder guide</Link></p></div><ControlsDemo /></div></section>
    </Shell>
  );
}
