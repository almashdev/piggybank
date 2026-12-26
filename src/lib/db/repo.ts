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

/** Columns whose name is not a word of the page. */
const FIELD: Record<string, string> = { from_local: 'part before the @', from_path: 'old address', to_path: 'new address', rate_pct: 'rate', live_url: 'page link', image_url: 'picture link', logo_url: 'logo address', mcc: 'shop code (MCC)', tx_hash: 'transaction id', slug: 'short name in the link', sending_domain: 'email domain', pct: 'percent', button_path: 'button page' };
/** The field a table rule is about, from the rule's name (<table>_<column>_check), or null when a person never types it. */
const fieldOf = (name: string | undefined) => (!name || /(hash|_enc|_id|_key|_sha256|_ref)$|^(id|key)$/.test(name) ? null : FIELD[name] ?? name.replace(/_/g, ' '));
/** Which box to look at, when a value does not pass the rules of its table. */
function badValue(code: string, m: string): string {
  if (code === '22007' || code === '22008') return 'That is not a date we can read. Use the form 2026-12-31.';
  if (code === '22003') return 'That number is too large.';
  const typed = /^invalid input syntax for type (numeric|integer|bigint|smallint|date|double precision)[^:]*: "([^"]{1,40})"/.exec(m);
  if (typed) return `"${typed[2]}" is not a ${typed[1] === 'date' ? 'date' : 'number'}.`;
  const [, table, rule] = /relation "([a-z0-9_]+)" violates check constraint "([a-z0-9_]+)"/.exec(m) ?? [];
  const f = fieldOf(rule?.startsWith(`${table}_`) ? /^(.+)_check\d*$/.exec(rule.slice(table!.length + 1))?.[1] : undefined);
  if (f) return `Check the ${f}: it is empty, too short, too long or not in the right form.`;
  const gone = fieldOf(/null value in column "([a-z0-9_]+)"/.exec(m)?.[1]);
  return gone ? `Fill in the ${gone}.` : 'One of the boxes is empty or not in the right form. Check each one and try again.';
}

/** What is used already: the words of a unique rule a person can meet, by its name. */
const TAKEN: Record<string, string> = { promo_code_pkey: 'code', referral_partner_code_key: 'link code', saved_reply_topic: 'topic', business_slug_key: 'short name in the link', job_posting_slug_key: 'short name in the link', business_sending_domain_key: 'email domain', seo_fact_subject_label_key: 'label', growth_question_question_key: 'question', growth_link_live_once: 'page link', staff_email_key: 'email', cardholder_email_key: 'email' };
function taken(m: string): string {
  const what = TAKEN[/unique constraint "([a-z0-9_]+)"/.exec(m)?.[1] ?? ''];
  return what ? `That ${what} is used already. Choose another one.` : 'That already exists.';
}

/** The database's refusal as a plain sentence (the functions raise with wording meant for people). */
export function dbMessage(e: unknown): string {
  const m = (e as { message?: string })?.message ?? '', code = (e as { code?: string })?.code ?? '';
  if (code === '25006') return 'This is a read-only view. Nothing was changed.';
  // exec_stmt_raise: one of our own functions raised it, so its words are for people
  if (code === '23505') return m && (e as { routine?: string })?.routine === 'exec_stmt_raise' ? m : taken(m);
  // a function that raises one of these itself says it in words; the engine names the rule
  if (['23514', '22P02', '23502', '22003', '22007', '22008'].includes(code)) return m && (e as { routine?: string })?.routine === 'exec_stmt_raise' ? m : badValue(code, m);
  if (code === '23503') return 'That refers to something that does not exist.';
  if (['42501', '22023', 'P0001', 'P0002', '42883'].includes(code) && m) return m;
  return 'Something went wrong. Try again.';
}
