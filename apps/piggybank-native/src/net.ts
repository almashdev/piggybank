// Every call has a time limit, so a slow network never leaves a screen waiting for good (pure: runs under node --test).
type Init = { method: string; headers: Record<string, string>; body?: string };
export type Reply = { status: number; json: () => Promise<unknown> };
export type Fetch = (url: string, init: Init) => Promise<Reply>;
type Raw = (url: string, init: Init & { signal: AbortSignal }) => Promise<Reply>;

const UPLOAD = /\/(staff\/social\/media|staff\/documents\/new|admin\/[a-z-]*upload[a-z-]*|admin\/investors\/document)$/;
const FILE = /\/(account\/(statement|evidence\/file|support\/file)|staff\/file|staff\/documents\/(open|page|file)|admin\/(books|documents|accounting|invoice|payout)\/file)$/;
const WRITE = /\/(account\/(act|quote|quote\/confirm|confirm\/run|reveal|recovery|pin-reset\/start|pin-reset\/finish|physical|delete|delete\/cancel|concierge\/act|business\/act|settings\/act)|staff\/(do|act|documents\/act|lead-email|call|growth\/campaign-test|view-as)|admin\/(documents\/send|licensing\/key|careers\/interview|careers\/interview-cancel)|terms\/ack|public\/call|public\/call\/change|support|notifications)$/;
export function limitFor(url: string, method: string): { ms: number; write: boolean } {
  const p = url.split('?')[0]!;
  if (method === 'GET') return { ms: 9_000, write: false };
  if (UPLOAD.test(p)) return { ms: 120_000, write: true };
  if (WRITE.test(p)) return { ms: 30_000, write: true };
  return { ms: FILE.test(p) ? 45_000 : 9_000, write: false };
}
/** What a write that got no answer says: it may have arrived, so the person looks before trying again. */
export const NO_ANSWER = 'No answer yet. Refresh the page to see if it went through before you try again.';
/** Wraps fetch with the time limit, and tells `ended` when the server says a session that was sent is over. */
export function timed(raw: Raw, ended?: (url: string, auth: string) => void, limit: typeof limitFor = limitFor): Fetch {
  return async (url, init) => {
    const { ms, write } = limit(url, init.method);
    const stop = new AbortController();
    let late = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const wait = new Promise<never>((_, no) => { timer = setTimeout(() => { late = true; stop.abort(); no(new Error('late')); }, ms); });
    try {
      const work = (async () => { const r = await raw(url, { ...init, signal: stop.signal }); return { status: r.status, body: await r.json().catch(() => null) }; })();
      work.catch(() => undefined);
      const { status, body } = await Promise.race([work, wait]);
      if (ended && init.headers.authorization && isEnded(url, body)) ended(url, init.headers.authorization);
      return { status, json: async () => body };
    } catch (e) {
      if (late && write) return { status: 0, json: async () => ({ ok: false, code: 'offline', error: NO_ANSWER }) };
      throw e;
    } finally { clearTimeout(timer); }
  };
}
/** Adds one header to every call, read when the call is made. */
export const withHeader = (raw: Raw, name: string, value: () => Promise<string | null>): Raw => async (url, init) => { const v = await value(); return raw(url, v ? { ...init, headers: { ...init.headers, [name]: v } } : init); };
/** The answer says the session ended (never for the sign-in calls themselves, where "auth" means a wrong code). */
export function isEnded(url: string, body: unknown): boolean {
  if (/\/(auth\/|staff\/(sign-in|second-factor|enrol)|investor\/(sign-in|use-link))/.test(url)) return false;
  return !!body && typeof body === 'object' && (body as { ok?: unknown }).ok === false && (body as { code?: unknown }).code === 'auth';
}
