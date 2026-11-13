import { notFound } from 'next/navigation';
import { Shell } from '@/components/site';
import { meta } from '@/features/site/content';
import { ApplyForm } from '@/features/site/forms';
import { careers } from '@/server/seo';
import { ORIGIN } from '@/lib/site';

type P = { params: Promise<{ slug: string }> };
const find = async (slug: string) => (await careers()).find((j) => j.slug === slug);

export async function generateMetadata({ params }: P) {
  const j = await find((await params).slug);
  if (!j) return { title: 'Role not found', robots: { index: false } };
  const t = `${j.title} at PiggyBank`;
  return meta({ title: t.length <= 48 ? t : j.title.slice(0, 48), path: `/careers/${j.slug}`, description: (j.summary.length >= 70 ? j.summary : `${j.summary} Apply to join the PiggyBank team with one short form.`).slice(0, 160) });
}
export default async function Page({ params }: P) {
  const j = await find((await params).slug);
  if (!j) notFound();
  const path = `/careers/${j.slug}`;
  const posting = { '@type': 'JobPosting', title: j.title, description: `${j.summary}\n\n${j.body}`, datePosted: j.published_at, employmentType: j.kind, url: ORIGIN + path,
    hiringOrganization: { '@type': 'Organization', name: 'PiggyBank', sameAs: ORIGIN }, jobLocationType: /remote/i.test(j.location) ? 'TELECOMMUTE' : undefined };
  return (
    <Shell path={path} trail={[['Home', '/'], ['Careers', '/careers'], [j.title]]} ld={[posting]}>
      <div className="wrap narrow page">
        <p className="kicker">{[j.team, j.location, j.kind].filter(Boolean).join(' · ')}</p><h1>{j.title}</h1>
        <p className="lead">{j.summary}</p>
        {j.body.split(/\n{2,}/).filter(Boolean).map((p, i) => <p key={i} style={{ whiteSpace: 'pre-line' }}>{p}</p>)}
        <div className="card" style={{ marginTop: 24 }}><h2>Apply</h2><ApplyForm slug={j.slug} /></div>
      </div>
    </Shell>
  );
}
