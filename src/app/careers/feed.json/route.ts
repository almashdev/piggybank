import { ORIGIN } from '@/lib/site';
import { careers } from '@/server/seo';

// The careers feed: open roles as JSON, for the company's central careers page to read. No pay figures, no
// applicant data. The tick can also push it to a configured address when it changes (src/server/jobs.ts).
export const dynamic = 'force-dynamic';
export async function GET() {
  const postings = (await careers()).map((j) => ({ ...j, url: `${ORIGIN}/careers/${j.slug}` }));
  return Response.json({ source: new URL(ORIGIN).host, brand: 'PiggyBank', apply_base: `${ORIGIN}/careers`, postings },
    { headers: { 'cache-control': 'public, max-age=300', 'access-control-allow-origin': '*', 'x-robots-tag': 'noindex' } });
}
