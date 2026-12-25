/** Run a job for every row: one that fails never stops the ones behind it, and the failure is still thrown at the end, so the job is reported. */
export async function forEachRow<T>(rows: T[], run: (row: T) => Promise<void>): Promise<void> {
  const failed: unknown[] = [];
  for (const r of rows) try { await run(r); } catch (e) { failed.push(e); }
  if (failed.length) throw failed[0];
}
