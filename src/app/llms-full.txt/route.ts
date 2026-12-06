import { llmsFull } from '@almash/kit/src/seo/llms.ts';
import { entityFacts } from '@/server/llms';

export const dynamic = 'force-dynamic';
export async function GET() { return new Response(llmsFull(await entityFacts()), { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } }); }
