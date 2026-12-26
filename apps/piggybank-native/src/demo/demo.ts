import type { Fetch } from '../net';

// The sample build (PB_DEMO=1, docs/apps/README.md): every signed-in screen opens by its link with no server and no account, for
// pictures on a Simulator. Its answers were recorded from the sample database by scripts/render/run.mjs record. metro.config.js
// leaves the recording out of every other build, and there `demo` is null.
export type Recorded = Record<string, unknown>;
const NOTHING = 'This is a sample build. Nothing is sent or changed.';
const name = (body: string | undefined): string => /"(?:name|op)":"([a-z_0-9]+)"/.exec(body ?? '')?.[1] ?? '';

/** Answers from the recording: the very same question first, then the same page or read asked another way. Anything else is refused in words. */
export function demoFetch(base: string, all: Recorded): Fetch {
  const near = new Map<string, unknown>();
  for (const [k, v] of Object.entries(all)) { const [method, url, ...body] = k.split(' '); const b = body.join(' '), loose = `${method} ${url!.split('?')[0]} ${name(b)}`; if (!near.has(loose)) near.set(loose, v); }
  return async (url, init) => {
    const path = url.startsWith(base) ? url.slice(base.length) : url;
    const got = all[`${init.method} ${path} ${init.body ?? ''}`.trim()] ?? near.get(`${init.method} ${path.split('?')[0]} ${name(init.body)}`);
    if (!got && name(init.body) === 'alert_opened') return { status: 200, json: async () => ({ ok: true, data: null }) };   // a note to the server, nobody reads an answer
    if (!got) console.info(`sample build: no answer for ${init.method} ${path} ${init.body ?? ''}`);   // for whoever records the answers again
    return { status: 200, json: async () => got ?? { ok: false, code: 'refused', error: NOTHING } };
  };
}
