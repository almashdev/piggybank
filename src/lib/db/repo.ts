// The one module that talks to the database (lint-enforced). The server holds no table privilege: every read and
// write is a function in schema app, called here by name with named arguments.
//   DATA_BACKEND=postgres (default): the driver over DATABASE_URL, as a login role that is a member of service_role.
//   DATA_BACKEND=supabase: POST <SUPABASE_URL>/rest/v1/rpc/<fn> with the service key, schema app (the slim REST service).
const NAME = /^[a-z][a-z0-9_]{1,62}$/;
const ARG = /^[a-z][a-z0-9_]{0,62}$/;
export type Args = Record<string, unknown>;
export class DbError extends Error {
  code: string; routine?: string;
  constructor(message: string, code: string, routine?: string) { super(message); this.code = code; this.routine = routine; }
}

type Sql = { unsafe: (q: string, a: never[]) => Promise<Array<Record<string, unknown>>> };
const g = globalThis as { __pbSql?: Sql };
async function sql(): Promise<Sql> {
  if (g.__pbSql) return g.__pbSql;
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('DATABASE_URL is not set');
  const { default: postgres } = await import('postgres');
  g.__pbSql = postgres(url, { max: Number(process.env.DB_POOL ?? 5), idle_timeout: 20, connect_timeout: 5, onnotice: () => {}, connection: { application_name: 'pb-web' } }) as unknown as Sql;
  return g.__pbSql;
}

export const backend = (): 'supabase' | 'postgres' => (process.env.DATA_BACKEND === 'supabase' ? 'supabase' : 'postgres');

export async function call<T = unknown>(fn: string, args: Args = {}): Promise<T> {
  if (!NAME.test(fn)) throw new Error(`bad function name: ${fn}`);
  const keys = Object.keys(args).filter((k) => args[k] !== undefined);
  for (const k of keys) if (!ARG.test(k)) throw new Error(`bad argument name: ${k}`);
  if (backend() === 'supabase') {
    const base = (process.env.SUPABASE_URL ?? '').replace(/\/+$/, ''), key = process.env.SUPABASE_SERVICE_ROLE_KEY ?? '';
    if (!base || !key) throw new Error('SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is not set');
    const r = await fetch(`${base}/rest/v1/rpc/${fn}`, {
      method: 'POST', cache: 'no-store', signal: AbortSignal.timeout(15_000),
      headers: { apikey: key, authorization: `Bearer ${key}`, 'content-type': 'application/json', 'content-profile': 'app', 'accept-profile': 'app' },
      body: JSON.stringify(Object.fromEntries(keys.map((k) => [k, args[k]])))
    });
    if (!r.ok) {
      const e = (await r.json().catch(() => ({}))) as { message?: string; code?: string };
      throw new DbError(e.message ?? `database answered ${r.status}`, e.code ?? String(r.status));
    }
    return (r.status === 204 ? null : await r.json()) as T;
  }
  const db = await sql();
  const list = keys.map((k, i) => `${k} => $${i + 1}`).join(', ');
  try {
    const rows = await db.unsafe(`select app.${fn}(${list}) as r`, keys.map((k) => args[k]) as never[]);
    return rows[0]?.r as T;
  } catch (e) {
    const x = e as { message?: string; code?: string; routine?: string };
    throw new DbError(x.message ?? 'database error', x.code ?? '', x.routine);
  }
}

/** The database's refusal as a plain sentence (the functions raise with wording meant for people). */
export function dbMessage(e: unknown): string {
  const m = (e as { message?: string })?.message ?? '', code = (e as { code?: string })?.code ?? '';
  if (code === '25006') return 'This is a read-only view. Nothing was changed.';
  // exec_stmt_raise: one of our own functions raised it, so its words are for people
  if (code === '23505') return m && (e as { routine?: string })?.routine === 'exec_stmt_raise' ? m : 'That already exists.';
  if (code === '23514' || code === '22P02' || code === '23502') return 'A value is missing or not in the allowed form.';
  if (code === '23503') return 'That refers to something that does not exist.';
  if (['42501', '22023', 'P0001', 'P0002', '42883'].includes(code) && m) return m;
  return 'Something went wrong. Try again.';
}
