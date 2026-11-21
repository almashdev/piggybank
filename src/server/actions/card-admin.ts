'use server';
import { revalidatePath } from 'next/cache';
import { requireAdmin, read, write } from '@/lib/server/session';
import { dbMessage } from '@/lib/db/repo';
import { DECLINE_CODES } from '@/integrations/issuer';
import { ensureAddress, runIssuerCommands, simulator } from '../card';
import { sendTelegramQueue } from '../jobs';
import type { FormState } from '@/components/client';
import { openAddress } from '@/features/card/address';
import { env } from '@/lib/server/env';

// The issuer simulator (Admin only, test issuer only, staging and dev only: never in production). Each run sends real
// signed webhooks through the normal route code, so the platform is tested end to end. Every run is in the audit log.
export async function simulateAction(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin('/admin/cards/simulator');
  const sim = await simulator();
  if (!sim) return { error: 'The simulator works only with the test issuer on staging or a developer machine. It is never available in production.' };
  const kind = String(fd.get('kind') ?? ''), holder = String(fd.get('holder') ?? ''), amount = Math.round(Number(fd.get('usd') ?? 0) * 100);
  if (!/^[0-9a-f-]{36}$/.test(holder)) return { error: 'Choose a cardholder first.' };
  // the issuer's own ids for this person (the issuer knows only its own): first live card, latest pending and settled payment
  const r = await read<{ card_ref: string | null; cardholder_ref: string | null; auth_id: string | null; tx_ref: string | null }>('admin', 'card_sim_ref', { holder }).catch(() => null);
  if (!r) return { error: 'That cardholder was not found, or the test issuer is off.' };
  const mcc = Number(fd.get('mcc') || 5411), merchant = { name: String(fd.get('merchant') || 'TEST MERCHANT').slice(0, 60), id: String(fd.get('merchant_id') || 'm_test').slice(0, 60) };
  let note = '';
  try {
    await write('admin', 'card_sim_log', { kind, holder });
    switch (kind) {
      case 'approve': { if (!r.card_ref) return { error: 'This cardholder has no issued card yet.' }; const a = await sim.authorize({ cardId: r.card_ref, amount, mcc, merchant, channel: (String(fd.get('channel') || 'online')) as 'online' }); note = a.approve ? `Approved (${a.authId}).` : `Declined: ${a.declineCode}.`; break; }
      case 'declines': if (!r.card_ref) return { error: 'No issued card.' }; await sim.declineEach(r.card_ref, DECLINE_CODES); note = `${DECLINE_CODES.length} declines sent, one per code.`; break;
      case 'clear': if (!r.auth_id) return { error: 'No pending payment to settle.' }; await sim.clear(r.auth_id, amount || undefined); note = 'Settled.'; break;
      case 'reverse': if (!r.auth_id) return { error: 'No pending payment to release.' }; await sim.reverse(r.auth_id); note = 'Released.'; break;
      case 'refund': if (!r.tx_ref) return { error: 'No settled payment to refund.' }; await sim.refund(r.tx_ref, amount); note = 'Refunded.'; break;
      case 'cb_opened': case 'cb_representment': case 'cb_won': case 'cb_lost': if (!r.tx_ref) return { error: 'No settled payment.' }; await sim.chargeback(r.tx_ref, kind.slice(3) as 'won', amount); note = `Chargeback ${kind.slice(3)} sent.`; break;
      case '3ds': if (!r.card_ref) return { error: 'No issued card.' }; await sim.threeds(r.card_ref, amount, merchant); note = 'Online payment check sent to the bot.'; break;
      case 'ship': case 'deliver': case 'activate': if (!r.card_ref) return { error: 'No issued card.' }; await sim.ship(r.card_ref, kind === 'ship' ? 'shipped' : kind === 'deliver' ? 'delivered' : 'activated'); note = 'Sent.'; break;
      case 'issuer_freeze': if (!r.card_ref) return { error: 'No issued card.' }; await sim.issuerFreeze(r.card_ref, true); note = 'Frozen by the issuer.'; break;
      case 'issuer_unfreeze': if (!r.card_ref) return { error: 'No issued card.' }; await sim.issuerFreeze(r.card_ref, false); note = 'Active again at the issuer.'; break;
      case 'fee': if (!r.cardholder_ref) return { error: 'This person is not at the issuer yet.' }; await sim.feeCharged(r.cardholder_ref, amount || 150); note = 'Issuer fee event sent.'; break;
      case 'out_of_order': if (!r.card_ref) return { error: 'No issued card.' }; await sim.outOfOrder(r.card_ref, amount || 900); note = 'Clearing sent before its authorization.'; break;
      case 'replay': { const last = [...sim.s.sent.keys()].pop(); if (!last) return { error: 'Nothing sent yet to replay.' }; await sim.replay(last); note = `Replayed ${last}.`; break; }
      case 'deposit': {
        // through the issuer's own deposit webhook, as a live Blowfish deposit arrives
        if (!r.cardholder_ref) return { error: 'This person is not at the issuer yet.' };
        const asset = String(fd.get('asset') || 'usdt-trc20');
        await ensureAddress(holder, asset);
        const sc = String(fd.get('screening') || 'clear');
        await sim.deposit({ cardholderId: r.cardholder_ref, asset, amount: String(fd.get('coins') || '100'), confirmations: Number(fd.get('confirmations') || 99),
          screening: sc === 'review' ? 'review' : 'clear', ...(fd.get('from') ? { from: String(fd.get('from')).slice(0, 100) } : {}) });
        note = 'Deposit sent by the test issuer.'; break;
      }
      default: return { error: 'Choose what to send.' };
    }
    await runIssuerCommands(20).catch(() => 0);
    await sendTelegramQueue(20).catch(() => 0);
  } catch (e) { return { error: (e as Error).message.slice(0, 200) }; }
  revalidatePath('/admin/cards/simulator');
  return { ok: note || 'Sent.' };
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
