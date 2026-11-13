// Container health: the process answers. /api/health also checks the database and the schema.
export const dynamic = 'force-dynamic';
export const GET = () => new Response('ok', { headers: { 'cache-control': 'no-store' } });
