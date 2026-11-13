import { call } from '@/lib/db/repo';
import { SCHEMA_MARKER } from '@/lib/schema-marker';

// { ok, biz, version, schema, db_schema }. schema is what this build expects; db_schema what the database has.
// A site older than its database still serves (ok); a site newer than its database fails the deploy check.
export const dynamic = 'force-dynamic';
export async function GET() {
  const schema = Number(SCHEMA_MARKER);
  let db: number | null = null;
  try { db = await call<number>('db_schema'); } catch { db = null; }
  const ok = db !== null && schema <= db;
  return Response.json({ ok, biz: 'piggybank', version: process.env.APP_VERSION ?? 'dev', schema, db_schema: db }, { status: ok ? 200 : 503, headers: { 'cache-control': 'no-store' } });
}
