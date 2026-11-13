// Node entry hook: the minute tick runs inside the server process (TICK=on in the container; off in builds and tests).
export async function register() {
  if (process.env.NEXT_RUNTIME !== 'nodejs' || process.env.TICK !== 'on') return;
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
