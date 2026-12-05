'use server';
import { write } from '@/lib/server/session';

/** The pop-up marks a release as seen the moment it opens. The database checks the name; a refusal changes nothing. */
export async function markReleaseSeen(release: string): Promise<void> {
  await write('staff', 'release_seen_mark', { release }).catch(() => undefined);
}
