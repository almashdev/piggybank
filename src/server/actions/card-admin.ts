'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin, read, write } from '@/lib/server/session';
import { dbMessage } from '@/lib/db/repo';
import { runSimulation } from '../card-sim';
import type { FormState } from '@/components/client';
import { openAddress } from '@/features/card/address';
import { env } from '@/lib/server/env';

// The issuer simulator (Admin only, test issuer only, staging and dev only: never in production). Each run sends real
// signed webhooks through the normal route code, so the platform is tested end to end. Every run is in the audit log.
export async function simulateAction(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin('/admin/cards/simulator');
  const r = await runSimulation((k) => { const v = fd.get(k); return typeof v === 'string' ? v : null; }, { read, write });
  if ('ok' in r) revalidatePath('/admin/cards/simulator');
  return r;
}

/** The shipping address of one physical card order, opened for the Admin fulfilling it. The database logs the opening. */
export async function shipmentAddressAction(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin('/admin/cards?view=shipments');
  try {
    const r = await read<{ sealed: string; holder: string } | null>('admin', 'card_shipment_address', { id: String(fd.get('id') ?? '') });
    if (!r) return { error: 'This order has no address any more (it is deleted 90 days after delivery).' };
    const a = openAddress(env.keyEnc(), r.holder, r.sealed);
    return { ok: 'Ship to:', secret: [a.name, a.line1, a.line2, `${a.city}${a.region ? `, ${a.region}` : ''} ${a.postal}`, a.country].filter(Boolean).join(' / ') };
  } catch { return { error: 'The address could not be opened.' }; }
}

/** The broadcast preview: the audience count and the exact text, nothing saved. */
export async function broadcastPreviewAction(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin('/admin/cards?view=broadcasts');
  try {
    const r = await read<{ recipients: number; text: string; minutes: number }>('admin', 'card_broadcast_preview', { audience: String(fd.get('audience') ?? ''), body: String(fd.get('body') ?? '') });
    return { ok: `${r.recipients} people, about ${r.minutes} min to send. Exactly what they get:`, secret: r.text };
  } catch (e) { return { error: dbMessage(e) }; }
}
