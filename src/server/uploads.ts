import 'server-only';
import { storeOnce, uploadKey } from '@almash/kit/uploads/server';
import { call, dbMessage } from '@/lib/db/repo';

/** What a save says: the sentence for the person, or why not. 503 is tried again by the device, any other refusal is the answer. */
export type Saved = { ok: string } | { error: string; status: number };
export const no = (error: string, status = 400): Saved => ({ error, status });
/** The database's refusal, or a fault worth another try. */
export function failed(e: unknown): Saved { const m = dbMessage(e); return no(m, m === dbMessage(null) ? 503 : 400); }
class Stop extends Error { constructor(readonly answer: Saved) { super('refused'); } }

/** Runs a save once for the key the device sent with the file: a retry after a lost answer gets the first answer back. A refusal
 *  stores nothing, so the same key may try again. `owner` is the signed-in person, never something the request says. */
export async function once(owner: string, place: string, req: Request, store: () => Promise<Saved>): Promise<Saved> {
  try {
    const r = await storeOnce<{ ok: string }>(call, { owner, place, key: uploadKey(req.headers) }, async () => { const a = await store(); if ('error' in a) throw new Stop(a); return a; });
    return r.ok ? r.answer : no('This is still being saved. Try again in a moment.', 503);
  } catch (e) { if (e instanceof Stop) return e.answer; throw e; }
}
