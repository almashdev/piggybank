import 'server-only';
import { call } from '@/lib/db/repo';
import { env } from '@/lib/server/env';
import { issuerAdapter, fakeIssuer, IssuerDown, IssuerRefused, type AuthDecisionHandler, type AuthRequest, type IssuerAdapter, type FakeBlowfish } from '@/integrations/issuer';
import { fundingFor, type FundingProvider } from '@/integrations/funding';
import { issuerState } from './account';
import { queueEmail } from './mail';

// The card platform's server side: it runs what the database asks of the issuer (the command outbox), stores and
// applies issuer webhooks, answers JIT authorizations, and sends the card emails. The database decides every rule;
// this file only carries messages between it and the outside.

const decide: AuthDecisionHandler = {
  async decide(r: AuthRequest) {
    const d = await call<{ approve: boolean; decline_code?: string; hold_id?: string }>('card_auth_decide', { p: { auth_id: r.authId, card_ref: r.cardId, amount: r.amount, currency: r.currency,
      merchant_name: r.merchant.name, merchant_id: r.merchant.id ?? null, mcc: r.mcc, channel: r.channel, country: r.country } });
    return { approve: d.approve, ...(d.decline_code ? { declineCode: d.decline_code as never } : {}), ...(d.hold_id ? { holdId: d.hold_id } : {}) };
  }
};
const wire = { decide, deliver: async (headers: Record<string, string>, body: string) => { await handleIssuerWebhook(headers, Buffer.from(body)); } };

export async function cardIssuer(): Promise<IssuerAdapter | null> { return issuerAdapter((await issuerState()).mode, wire); }
/** The simulator: only with the fake issuer, and in production only when PB_SIMULATOR=1 is set on purpose. */
export async function simulator(): Promise<FakeBlowfish | null> {
  if ((await issuerState()).mode !== 'fake') return null;
  if (process.env.NODE_ENV === 'production' && process.env.PB_SIMULATOR !== '1') return null;
  return fakeIssuer(wire);
}
export const authDecision = decide;
export async function funding(): Promise<FundingProvider | null> { return fundingFor((await issuerState()).mode); }

type Cmd = { id: number; key: string; op: string; args: Record<string, unknown>; cardholder_ref: string | null; holder: string | null; tier: string | null; card_ref: string | null; card_kind: string | null; design: string | null };
/** Send what the database queued for the issuer; each result goes back so the database stays the record. */
export async function runIssuerCommands(limit = 20): Promise<number> {
  const due = await call<Cmd[]>('issuer_cmd_due', { p_limit: limit });
  if (!due.length) return 0;
  const a = await cardIssuer();
  if (!a) { for (const c of due) await call('issuer_cmd_done', { p_id: c.id, p_ok: false, p_error: 'the issuer connection is off' }); return 0; }
  const caps = await a.capabilities();
  // a cardholder made at the issuer earlier in this batch: its card can be issued in the same run
  const madeRef = new Map<string, string>();
  for (const c of due) {
    if (!c.cardholder_ref && c.holder && madeRef.has(c.holder)) c.cardholder_ref = madeRef.get(c.holder)!;
    let result: Record<string, unknown> | null = null;
    try {
      const n = (k: string) => Number(c.args[k] ?? 0);
      switch (c.op) {
        case 'cardholder': { const ref = (await a.createCardholder({ externalUserId: c.holder!, tier: c.tier ?? 'piglet' })).cardholderId; madeRef.set(c.holder!, ref); result = { cardholder_ref: ref }; break; }
        case 'issue': {
          if (!c.cardholder_ref) throw new IssuerDown('waiting for the cardholder at the issuer');
          const k = await a.issueCard({ cardholderId: c.cardholder_ref, type: (c.card_kind ?? 'virtual') as 'virtual', design: c.design ?? 'piglet', limits: { perTx: n('tx'), daily: n('day'), monthly: n('month') }, idempotencyKey: c.key });
          result = { card_ref: k.cardId, last4: k.last4, exp_m: String(k.expMonth), exp_y: String(k.expYear) }; break;
        }
        case 'freeze': if (c.card_ref) await a.freezeCard(c.card_ref, c.args.reason === 'admin' ? 'admin' : 'user'); break;
        case 'unfreeze': if (c.card_ref) await a.unfreezeCard(c.card_ref); break;
        case 'terminate': if (c.card_ref) await a.terminateCard(c.card_ref, (c.args.reason as 'closed') ?? 'closed'); break;
        case 'limits': if (c.card_ref) await a.setLimits(c.card_ref, { perTx: n('tx'), daily: n('day'), monthly: n('month') }); break;
        case 'controls': if (c.card_ref && caps.channelControls) await a.setControls(c.card_ref, { online: !!c.args.online, inStore: !!c.args.in_store, contactless: !!c.args.contactless, atm: !!c.args.atm,
          foreign: !!c.args.foreign, blockedMccs: (c.args.blocked_mccs as number[]) ?? [], blockedMerchantIds: (c.args.blocked_merchants as string[]) ?? [] }); break;
        // JIT: the balance lives here and the issuer asks before each payment, so there is nothing to move at the issuer
        case 'credit': if (caps.fundingModel === 'prefunded') { if (!c.cardholder_ref) throw new IssuerDown('waiting for the cardholder at the issuer'); await a.creditCardholder({ cardholderId: c.cardholder_ref, amount: n('cents'), idempotencyKey: c.key, memo: String(c.args.memo ?? 'Credit') }); } break;
        case 'debit': if (caps.fundingModel === 'prefunded') { if (!c.cardholder_ref) throw new IssuerDown('waiting for the cardholder at the issuer'); await a.debitCardholder({ cardholderId: c.cardholder_ref, amount: n('cents'), idempotencyKey: c.key, memo: String(c.args.memo ?? 'Debit') }); } break;
        case 'threeds': if (a.respond3ds) await a.respond3ds(String(c.args.challenge), c.args.approve === true); break;
        case 'dispute': if (a.createDispute && caps.disputesApi && c.args.tx) result = { dispute_ref: (await a.createDispute({ transactionId: String(c.args.tx), reason: c.args.reason as 'not_me', evidence: [], idempotencyKey: c.key })).disputeId }; break;
        default: break;
      }
      await call('issuer_cmd_done', { p_id: c.id, p_ok: true, p_result: result });
    } catch (e) {
      const why = e instanceof IssuerRefused ? `refused: ${e.message}` : (e as Error).message;
      await call('issuer_cmd_done', { p_id: c.id, p_ok: false, p_error: why.slice(0, 300) }).catch(() => undefined);
    }
  }
  return due.length;
}

/** Apply stored issuer events; then whatever they asked for goes out (issuer commands, bot messages). */
export async function processIssuerEvents(limit = 50): Promise<number> {
  const r = await call<{ done: number }>('issuer_events_process', { p_limit: limit });
  return r.done;
}

/** A webhook: the signature on the raw body, stored, acknowledged; applied right after (and by the tick if that fails). */
export async function handleIssuerWebhook(headers: Record<string, string>, raw: Buffer): Promise<{ status: number; stored?: boolean }> {
  const a = await cardIssuer();
  if (!a || !a.verifyWebhook(headers, raw)) return { status: 401 };
  let event;
  try { event = a.parseWebhook(raw); } catch { return { status: 400 }; }
  const r = await call<{ stored: boolean }>('issuer_event_put', { p_issuer: a.name.replace(/-/g, '_'), p_event: event });
  await processIssuerEvents(20).catch(() => 0);
  await runIssuerCommands(10).catch(() => 0);
  const { sendTelegramQueue } = await import('./jobs');
  await sendTelegramQueue(10).catch(() => 0);
  return { status: 200, stored: r.stored };
}

/** The branded emails for card events (the database already made the portal update, the push and the bot message). */
export async function sendCardMail(): Promise<number> {
  const due = await call<Array<{ code: string; to: string; vars: Record<string, string>; dedupe: string }>>('card_mail_due', { p_limit: 20 });
  for (const m of due) await queueEmail(m.code, m.to, m.vars, m.dedupe);
  return due.length;
}

/** The deposit address for a person and an asset, made by the funding provider the first time. */
export async function ensureAddress(holderId: string, assetId: string): Promise<boolean> {
  const f = await funding();
  if (!f) return false;
  const a = await f.address(holderId, assetId);
  return call<boolean>('fund_address_put', { p_holder: holderId, p_asset: assetId, p_address: a.address, p_ref: a.ref });
}
/** A rate from the provider, never from the browser. */
export async function liveRate(symbol: string): Promise<{ usd: number; source: string } | null> {
  const f = await funding();
  return f ? f.rate(symbol).catch(() => null) : null;
}

/** Synthetic checks for the status page, once a minute. */
export async function statusProbe(): Promise<number> {
  const timed = async (fn: () => Promise<unknown>) => { const t = Date.now(); try { await fn(); return { ok: true, ms: Date.now() - t }; } catch { return { ok: false, ms: Date.now() - t }; } };
  const a = await cardIssuer();
  const checks: Record<string, { ok: boolean; ms: number }> = {
    web: await timed(() => call('db_schema')),
    issuer: a ? await timed(() => a.getProgramBalance()) : { ok: false, ms: 0 },
    bot: { ok: !!(process.env.TELEGRAM_BOT_TOKEN || env.fake()), ms: 0 },
    email: await timed(async () => { const h = await call<{ ok: boolean }>('health_probe'); if (!h.ok) throw new Error('email'); })
  };
  if (!a) delete checks.issuer;
  await call('status_probe', { p: checks });
  return Object.keys(checks).length;
}

/** Nightly: the ledger against the issuer's own balances (prefunded issuers), or against itself (JIT). */
export async function reconcile(): Promise<number> {
  const a = await cardIssuer();
  if (!a) return 0;
  const caps = await a.capabilities();
  const program = await a.getProgramBalance().catch(() => null);
  const r = await call<{ mismatches: number }>('card_reconcile', { p: { model: caps.fundingModel, program_cents: program?.available ?? null, holders: [] } });
  return r.mismatches;
}
