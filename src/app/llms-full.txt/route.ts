import { llmsFull } from '@almash/kit/src/seo/llms.ts';
import { entityFacts, guidesMarkdown } from '@/server/llms';

export const dynamic = 'force-dynamic';
export async function GET() { const [facts, guides] = await Promise.all([entityFacts(), guidesMarkdown()]); return new Response(llmsFull(facts) + guides, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } }); }
