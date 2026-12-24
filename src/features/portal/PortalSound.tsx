import { AlertSound } from '@almash/kit/src/fx/AlertSound.tsx';
import { MuteButton } from '@almash/kit/src/fx/MuteButton.tsx';
import { Live } from '@/components/client';
import { read } from '@/lib/server/session';

/** A soft cue when a new alert arrives, and the sound switch (one choice per browser). The count is the staff member's unseen alerts;
 *  the page refreshes itself when alerts move, so the count changes and the cue plays once. A failed read changes nothing. */
export async function PortalSound() {
  const rows = await read<Array<{ seen: boolean }>>('staff', 'alerts').catch(() => [] as Array<{ seen: boolean }>);
  return (<span className="portal-sound"><Live topics={['alerts', 'inbox', 'chat', 'support', 'cases', 'todos']} /><AlertSound count={rows.filter((a) => !a.seen).length} /><MuteButton /></span>);
}
