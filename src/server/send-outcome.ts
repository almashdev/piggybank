// A sending job that could send nothing says so (pure). `own`: the one address or message is at fault (a person who blocked the bot, a removed
// browser), so the sending itself works.
export interface Outcome { ok: boolean; error?: string; own?: boolean }
/** Throws the provider's own words when a batch had something to send and nothing went, for a reason that is not each address's own. */
export function allFailed(what: string, out: Outcome[]): void {
  if (out.some((r) => r.ok)) return;
  const fault = out.find((r) => !r.own);
  if (fault) throw new Error(`${what}: none of ${out.length} went out. ${fault.error || 'No reason was given'}`);
}
/** What a job answers, as the count the Health page keeps: null when the job does not count. */
export const didWork = (r: unknown): number | null => (typeof r === 'number' && Number.isInteger(r) && r >= 0 ? r : null);
