// Node entry hook: the minute tick runs inside the server process (TICK=on in the container; off in builds and tests).
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  // how long each page under /staff and /admin took: the pattern of the page and nothing else, one To do a day names slow ones (0144)
  const { watchPages } = await import('@almash/kit/page-time');
  watchPages({ save: async (rows) => (await import('@/lib/db/repo')).call('page_time_add', { p: rows }) });
  if (process.env.TICK !== 'on') return;
  const { runTick } = await import('./server/jobs');
  const g = globalThis as { __pbTick?: ReturnType<typeof setInterval> };
  if (g.__pbTick) return;
  let busy = false;
  g.__pbTick = setInterval(async () => {
    if (busy) return;
    busy = true;
    try { await runTick(); } catch (e) { console.error('tick failed', (e as Error).message); } finally { busy = false; }
  }, 60_000);
  g.__pbTick.unref?.();
}

/** The server's own request errors (migration 0042): kept with the browser's crashes, one quiet To do per error, read by
 *  self-healing. Not-found and redirect signals are left out (kit serverErrorRow). The kit row does not mask the message,
 *  so e-mail addresses and phone numbers are taken out here before it is written. */
export async function onRequestError(err: unknown, request: { path?: string }) {
  if (process.env.NEXT_RUNTIME !== 'nodejs') return;
  try {
    const { serverErrorRow } = await import('@almash/kit/src/client-error/server.ts');
    // a refusal written for a person (a role that may not open the page) is not a fault of the site
    if ((err as { code?: unknown } | null)?.code === '42501') return;
    const row = serverErrorRow(err, request);
    if (!row) return;
    const { maskPersonal } = await import('@almash/kit/src/db/friendly.ts');
    const { call } = await import('@/lib/db/repo');
    await call('site_error_log', { p: { ...row, message: maskPersonal(row.message) } });
  } catch { /* an error report never causes an error */ }
}
