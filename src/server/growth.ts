import 'server-only';
import { call } from '@/lib/db/repo';
import { env } from '@/lib/server/env';
import { holidaysBetween, torontoToday } from '@/features/growth/holidays';
import { fetchPublicPage, readLink, UnsafeUrl, type LinkState } from '@/integrations/link-check';
import { queueEmail } from './mail';

// The jobs behind the growth desk and the books that need the outside world or the shared holiday rules.

/** This week's jobs, the holiday drafts 21 days ahead and the approved campaigns of the day. */
export const growthTick = () => call('growth_tick', { p: { holidays: holidaysBetween(torontoToday(), 21) } });

/** Each live link once a week: only the stored public page is fetched (integrations/link-check), never in test mode. */
export async function checkLinks(): Promise<number> {
  const due = await call<Array<{ id: string; url: string }>>('growth_links_due', { p_limit: 10 }), host = new URL(env.origin()).hostname;
  for (const l of due) {
    let state: LinkState = 'error', http: number | null = null, note = '';
    if (env.fake()) { state = l.url.includes('gone') ? 'gone' : 'ok'; http = state === 'gone' ? 404 : 200; note = state === 'gone' ? 'The page is not there any more.' : 'The link is there.'; }
    else {
      try { const p = await fetchPublicPage(l.url), r = readLink(p, host === 'localhost' || /^\d/.test(host) ? 'piggybank.cards' : host); state = r.state; note = r.note; http = p.status; }
      catch (e) { state = e instanceof UnsafeUrl ? 'refused' : 'error'; note = e instanceof UnsafeUrl ? `${e.message}.` : 'The site did not answer. It is tried again next week.'; }
    }
    await call('growth_link_checked', { p_id: l.id, p_state: state, p_http: http, p_note: note });
  }
  return due.length;
}

/** The rows of the Bank of Canada's answer: [{ d: day, FXUSDCAD: { v: rate } }]. Anything else is no rate at all. */
export function bankRates(j: unknown): Array<{ day: string; rate: string }> {
  const o = (j as { observations?: unknown })?.observations;
  return (Array.isArray(o) ? o : []).flatMap((x: { d?: unknown; FXUSDCAD?: { v?: unknown } }) => (typeof x?.d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(x.d) && typeof x.FXUSDCAD?.v === 'string' && /^\d+(\.\d+)?$/.test(x.FXUSDCAD.v) ? [{ day: x.d, rate: x.FXUSDCAD.v }] : []));
}
/** Daily rates for the books. Off unless an Admin chose the public source: the Bank of Canada's Valet service is free and needs no key
 *  (https://www.bankofcanada.ca/valet-api-how-to/, read Dec 2026). The path and the answer's shape are from its long-standing format and
 *  could not be tried from the build machine: an answer that does not fit stores nothing and the missing-rate to-do stays open. */
export async function fxSync(fetcher: typeof fetch = fetch): Promise<number> {
  const s = await call<{ source: string; quote: string; missing: Array<{ base: string; from: string }>; last_day: string | null }>('fx_state');
  if (s.source !== 'bank_of_canada' || s.quote !== 'CAD' || env.fake()) return 0;
  const today = torontoToday(), first = [s.missing.find((m) => m.base === 'USD')?.from, s.last_day, today].filter(Boolean).sort()[0]!;
  const start = new Date(Date.parse(`${first}T00:00:00Z`) - 6 * 86_400_000).toISOString().slice(0, 10);
  const r = await fetcher(`https://www.bankofcanada.ca/valet/observations/FXUSDCAD/json?start_date=${start}&end_date=${today}`, { signal: AbortSignal.timeout(15_000) });
  if (!r.ok) throw new Error(`The rate source answered ${r.status}`);
  const rows = bankRates(await r.json());
  return rows.length ? call<number>('fx_put', { p_rows: rows }) : 0;
}

/** Licence invoices: made once a month by the database on the set day, each licensee admin told once. */
export async function licenceInvoices(): Promise<number> {
  const due = await call<Array<{ code: string; to: string; vars: Record<string, string>; dedupe: string }>>('job_licence_invoices');
  for (const d of due) await queueEmail(d.code, d.to, d.vars, d.dedupe);
  return due.length;
}
