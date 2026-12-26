import 'server-only';
import { call } from '@/lib/db/repo';
import { env } from '@/lib/server/env';
import { telegram } from '@/integrations/telegram';
import { senders } from '@/integrations/mail';
import { cardIssuer, funding } from './card';

// The checks behind the public status page: one real check for every part. A part that cannot be checked yet (no bot
// token, no email provider, no card issuer) is left out, and the page says "not checked yet": it is never called working.
export interface Facts {
  issuer_mode: string; concierge_on: boolean; networks: Record<string, string[]>; stuck: Record<string, number>;
  email: { late: number; sent: number; failed: number }; bot_late: number; payments_ok: boolean | null;
}
export type Check = { ok: boolean; ms: number };
/** Which networks each top-up part covers. */
export const CHAINS: Record<string, string> = { topups_btc: 'bitcoin', topups_eth: 'erc20', topups_tron: 'trc20', topups_solana: 'solana', topups_ton: 'ton', topups_bnb: 'bep20', topups_litecoin: 'litecoin', topups_dogecoin: 'dogecoin' };
/** Email works when nothing is late and most of the last hour's emails were accepted. */
export const emailOk = (e: Facts['email']): boolean => e.late === 0 && !(e.failed >= 3 && e.failed > e.sent);

const timed = async (fn: () => Promise<boolean>): Promise<Check> => { const t = Date.now(); try { return { ok: await fn(), ms: Date.now() - t }; } catch { return { ok: false, ms: Date.now() - t }; } };
/** This server's own address: the public one in production, so the check goes through the front door like a visitor. */
export const self = (): string => (env.fake() || !env.origin().startsWith('https://') ? `http://127.0.0.1:${process.env.PORT ?? 3000}` : env.origin());

/** `now`: the top-up networks are checked every five minutes, everything else every minute. */
export async function statusProbe(now = new Date(), all = false): Promise<number> {
  const f = await call<Facts>('status_facts');
  // a test issuer on the live site is not a service: its parts stay "not checked yet"
  const a = f.issuer_mode === 'live' || (f.issuer_mode === 'fake' && env.fake()) ? await cardIssuer() : null;
  const get = (path: string, init?: RequestInit) => fetch(`${self()}${path}`, { ...init, cache: 'no-store', redirect: 'manual', signal: AbortSignal.timeout(8000), headers: { 'user-agent': 'PiggyBankStatusCheck/1.0' } });
  // an answer from the edge that asks for a browser check is still an answer: the site is up
  const up = async (path: string) => { const r = await get(path); return r.status === 200 || r.headers.has('cf-mitigated'); };
  const jobs: Record<string, () => Promise<boolean>> = {
    web: async () => (await up('/api/health')) && (await up('/fees')),
    concierge: async () => { await call('concierge_offers', {}); return f.payments_ok !== false; }
  };
  if (process.env.TELEGRAM_BOT_TOKEN || env.fake()) jobs.bot = async () => (await telegram().health()).ok && f.bot_late === 0;
  const s = senders();
  if (s.ses || s.fake) jobs.email = async () => emailOk(f.email);
  if (a) {
    jobs.issuer = async () => { await a.getProgramBalance(); return true; };
    // the address the issuer asks before each payment: it must be up, and refuse an unsigned request, fast
    jobs.authorizations = async () => { const t = Date.now(); const r = await get('/api/issuer/authorize', { method: 'POST', body: '{}' }); return r.status === 401 && Date.now() - t < 2000; };
    if (all || now.getUTCMinutes() % 5 === 0) {
      const src = await funding(), rate = new Map<string, Promise<boolean>>();
      const live = (sym: string) => { if (!rate.has(sym)) rate.set(sym, src ? src.rate(sym).then((r) => r.usd > 0) : Promise.resolve(false)); return rate.get(sym)!; };
      for (const [part, net] of Object.entries(CHAINS)) {
        const symbols = f.networks[net];
        if (symbols?.length) jobs[part] = async () => !f.stuck[net] && (await Promise.all(symbols.map(live))).every(Boolean);
      }
    }
  }
  const out: Record<string, Check> = {};
  await Promise.all(Object.entries(jobs).map(async ([k, fn]) => { out[k] = await timed(fn); }));
  await call('status_probe', { p: out });
  return Object.keys(out).length;
}

/** The public Telegram channel for incident posts: known to the database only when the bot can really see it. */
export async function statusChannel(): Promise<string> {
  const ref = (process.env.TELEGRAM_CHANNEL_ID ?? '').trim();
  const c = ref ? await telegram().channel(ref) : null;
  await call('status_channel_set', { p_chat: c?.id ?? null, p_handle: c?.handle ?? null });
  return ref && !c ? 'the bot cannot see the channel' : c ? 'set' : 'none';
}
