import { notFound } from 'next/navigation';
import { Shell } from '@/components/site';
import { meta } from '@/features/site/content';
import { LEGAL, LEGAL_VERSION } from '@/features/site/legal';
import { LegalBody } from '@/features/site/LegalPage';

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
      <div className="wrap narrow page"><LegalBody doc={{ kicker: `Version of ${LEGAL_VERSION}`, ...d }} /></div>
    </Shell>
  );
}
