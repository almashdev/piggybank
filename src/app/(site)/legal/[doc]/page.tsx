import { notFound } from 'next/navigation';
import { Shell } from '@/components/site';
import { LEGAL, meta } from '@/features/site/content';

type P = { params: Promise<{ doc: string }> };
export async function generateMetadata({ params }: P) {
  const { doc } = await params; const d = LEGAL[doc];
  return d ? meta({ title: `PiggyBank ${d.title.toLowerCase()}`, path: `/legal/${doc}`, description: d.description }) : { title: 'Not found', robots: { index: false } };
}
export default async function Page({ params }: P) {
  const { doc } = await params; const d = LEGAL[doc];
  if (!d) notFound();
  return (
    <Shell path={`/legal/${doc}`} trail={[['Home', '/'], [d.title]]}>
      <div className="wrap narrow page">
        <p className="kicker">Legal</p><h1>{d.title}</h1><p className="muted">Version of November 2026. This text is a working draft until the company&apos;s lawyer has reviewed it.</p>
        {d.sections.map(([h, ps]) => <section key={h}><h2>{h}</h2>{ps.map((p) => <p key={p}>{p}</p>)}</section>)}
      </div>
    </Shell>
  );
}
