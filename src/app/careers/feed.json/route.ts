import { ORIGIN } from '@/lib/site';
import { careers } from '@/server/seo';

// The careers feed the company's central careers page reads. The shape is a fixed contract:
//   { roles: [{ id, title, business, type, location, summary, apply_url }], updated_at }
// No pay figures and no applicant data. apply_url is the role's own page on this site.
export const dynamic = 'force-dynamic';
export async function GET() {
  const jobs = await careers();
  const roles = jobs.map((j) => ({ id: j.id, title: j.title, business: 'piggybank', type: j.kind, location: j.location, summary: j.summary, apply_url: `${ORIGIN}/careers/${j.slug}` }));
  const updated_at = jobs.reduce((m, j) => (j.updated_at > m ? j.updated_at : m), '') || new Date().toISOString();
  return Response.json({ roles, updated_at }, { headers: { 'cache-control': 'public, max-age=600', 'access-control-allow-origin': '*', 'x-robots-tag': 'noindex' } });
}
