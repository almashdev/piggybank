import type { Job, Sender } from '@almash/kit/uploads';

type Queue = { group(group: string): Job[]; wake(): void };
/** The files of a post stand in the order they arrive at the server. So a file stands back while one picked before it is still to
 *  go, a failed try included. A refused one holds nobody up: Retry puts it last. */
export const inTurn = (queue: () => Queue, send: Sender): Sender => async (job, ctx) => {
  const q = queue();
  if (q.group(job.group).some((j) => j.born < job.born && (j.state === 'waiting' || j.state === 'sending'))) throw new Error('not its turn');
  const result = await send(job, ctx);
  setTimeout(() => q.wake(), 0);   // those that stood back go now, without waiting out their pause
  return result;
};
