// Chain screening of every inbound deposit, before it can be credited (owner default 2026-11-21: AMLBot, pay per
// check). Sanctioned, stolen or mixer funds are held: the deposit goes to the database as "review" (or "blocked"),
// which holds it and opens a staff case under the account-action policy (CARD_SPEC 3.12). A failed check is never a
// pass: the deposit stays pending and is checked again. TRM Labs and Chainalysis have a slot for later.
import { createHash } from 'node:crypto';

export type Verdict = 'clear' | 'review' | 'blocked';
const RANK: Record<string, number> = { clear: 0, pending: 1, review: 2, blocked: 3 };
/** The issuer's answer and ours as one: the worse one. `ours` is 'pending' when our check has no answer (yet), null when it does not run. */
export function combined(issuer: Verdict | null | undefined, ours: Verdict | 'pending' | null): Verdict | 'pending' {
  if (ours === null) return issuer ?? 'pending';
  return issuer && RANK[issuer]! > RANK[ours]! ? issuer : ours;
}
export interface ScreenInput { asset: string; address: string; tx_hash: string; amount: string; from?: string }
export interface ScreenResult { verdict: Verdict; categories: string[]; score: number | null; ref: string | null }
export interface Screener { readonly name: string; check(x: ScreenInput): Promise<ScreenResult> }
export class ScreeningDown extends Error {}
type Env = Record<string, string | undefined>;

/** What a provider's categories mean for us: sanctions and theft block, mixers and darknet hold for a person. */
export function verdictOf(categories: string[], score: number | null, reviewAbove = 0.5, blockAbove = 0.85): Verdict {
  const c = categories.map((x) => x.toLowerCase());
  if (c.some((x) => /sanction|stolen|theft|terror|ransom|scam/.test(x)) || (score !== null && score >= blockAbove)) return 'blocked';
  if (c.some((x) => /mixer|tumbler|darknet|gambling_illegal|high_risk|exchange_fraud/.test(x)) || (score !== null && score >= reviewAbove)) return 'review';
  return 'clear';
}

/** The hash a screener can look up. A hosted processor names a deposit by its own payment number until it says the transaction: that number is
 *  on no chain, so there is nothing to screen yet, and the deposit waits. */
export const chainHash = (n: { tx_hash: string; chain_hash?: string | null; provider_id?: string | null }): string | null =>
  n.chain_hash || (n.provider_id && n.tx_hash === `nowpay${n.provider_id}` ? null : n.tx_hash);

/** Tests and local work: a sender address that starts with TESTFLAG is a mixer, TESTSANCTION is sanctioned. */
export const fakeScreener: Screener = {
  name: 'fake',
  async check(x) {
    const s = (x.from ?? '').toUpperCase();
    const categories = s.startsWith('TESTSANCTION') ? ['sanctions'] : s.startsWith('TESTFLAG') ? ['mixer'] : [];
    return { verdict: verdictOf(categories, null), categories, score: categories.length ? 1 : 0, ref: `fake_${createHash('sha256').update(x.tx_hash).digest('hex').slice(0, 12)}` };
  }
};

// AMLBot's check API: a transaction (hash, address, asset) with a token of md5(hash:accessKey:accessId); it answers a
// risk score from 0 to 1 and the signal categories. Needs AMLBOT_ACCESS_ID and AMLBOT_ACCESS_KEY.
export function amlbot(env: Env, f: typeof fetch = fetch): Screener | null {
  const id = env.AMLBOT_ACCESS_ID, key = env.AMLBOT_ACCESS_KEY, base = (env.AMLBOT_URL ?? 'https://extrnlapiendpoint.silencatech.com').replace(/\/+$/, '');
  if (!id || !key) return null;
  return {
    name: 'amlbot',
    async check(x) {
      const hash = x.tx_hash, token = createHash('md5').update(`${hash}:${key}:${id}`).digest('hex');
      const body = new URLSearchParams({ hash, address: x.address, asset: x.asset.split('-')[0]!.toUpperCase(), direction: 'deposit', token, accessId: id, locale: 'en_US', flow: 'fast' });
      const r = await f(base, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body, signal: AbortSignal.timeout(20_000) });
      const j = (await r.json().catch(() => null)) as { result?: boolean; data?: { riskscore?: number; signals?: Record<string, number>; uid?: string } } | null;
      if (!r.ok || !j?.result || !j.data) throw new ScreeningDown(`AMLBot answered ${r.status}`);
      const categories = Object.entries(j.data.signals ?? {}).filter(([, v]) => Number(v) > 0.05).map(([k]) => k);
      const score = typeof j.data.riskscore === 'number' ? j.data.riskscore : null;
      return { verdict: verdictOf(categories, score), categories, score, ref: j.data.uid ?? null };
    }
  };
}
/** The later slot: TRM Labs or Chainalysis KYT. Closed until its client is written; selecting it fails closed. */
export function laterSlot(name: 'trm' | 'chainalysis'): Screener {
  return { name, async check() { throw new ScreeningDown(`${name} screening is not connected yet`); } };
}
export function screenerFor(mode: string, env: Env = process.env, f: typeof fetch = fetch): Screener | null {
  if (mode === 'fake') return fakeScreener;
  if (mode !== 'live') return null;
  const pick = env.SCREENING_PROVIDER ?? 'amlbot';
  if (pick === 'trm' || pick === 'chainalysis') return laterSlot(pick);
  return amlbot(env, f);
}
