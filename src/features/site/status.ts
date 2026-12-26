// The words and shapes of the status and transparency pages, shared by the website and the app.
import { longDate } from '../../lib/dates.ts';
export interface StatusData { at: string | null; overall: number; channel: string | null;
  components: Array<{ key: string; name: string; status: string; note: string | null; checked_at: string | null; uptime_90d: number | null; days: Array<{ d: string; ok: number }> }>;
  incidents: Array<{ id: string; component: string; title: string; impact: string; status: string; started_at: string; resolved_at: string | null; updates: Array<{ status: string; body: string; at: string }> }> }
export interface Attestation { month: string; balances_cents: number; points_cents: number; held_cents: number; by: string; note: string | null; file: boolean; sha256: string | null; published_at: string }
export interface TransparencyData { fee_bps: number; fx: string; physical_usd: number; point_cents: number; custody: string; wallets: string; security_contact: string; last_pentest: string; wind_down_days: number; wind_down_months: number;
  month: string; live: boolean; notice_days: number;
  tiers: Array<{ name: string; design: string; price_cents: number | null; one_time: boolean; rate: number }>;
  actions: { cases: number; by_reason: Record<string, number>; median_hours: number | null; returned_pct: number | null }; disputes: { opened: number; won: number; lost: number };
  months: Array<{ month: string; restricted: number; cases: number; reply_hours: number | null; decision_hours: number | null; disputes: number }>;
  sla: Array<{ tier: string; target_hours: number; on_time_pct: number | null }>; attestations: Attestation[];
  incidents: Array<{ title: string; component: string; impact: string; started_at: string; resolved_at: string | null; minutes: number | null }>;
  terms: Array<{ at: string; told_at: string | null; what: string; old: string | null; new: string | null; coming: boolean }> }

export const STATUS_WORD: Record<string, string> = { operational: 'Working', degraded: 'Slower than normal', partial_outage: 'Partly down', major_outage: 'Down', maintenance: 'Planned work', unknown: 'No recent check' };
export { whenToronto as statusDate } from '../../lib/dates.ts';
/** Under the bars, on the website and in the app. With no recent check the figure is history and says so: it is no news about now. */
export const uptimeWords = (status: string, uptime: number | null, days: number): string => {
  const over = `${uptime}% over ${days < 90 ? `${days} ${days === 1 ? 'day' : 'days'} measured` : '90 days'}`;
  return status === 'unknown' ? `Before the checks stopped: ${over}` : over;
};
export const statusLead = (s: StatusData): string => {
  const unknown = s.components.filter((c) => c.status === 'unknown').length;
  if (s.overall > 1) return 'Something is down. Details and updates below.';
  if (s.overall === 1) return 'Something is slower than normal. Details below.';
  if (unknown === s.components.length) return 'The checks have not run yet. Ask the bot if something is not working for you.';
  return unknown ? 'Everything we could check is working.' : 'Everything is working.';
};
export const usdCents = (c: number | null | undefined) => `$${(Number(c ?? 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
export const monthName = (m: string) => new Date(`${m.slice(0, 7)}-15T12:00:00Z`).toLocaleDateString('en-US', { month: 'long', year: 'numeric', timeZone: 'UTC' });

export const feeRows = (t: TransparencyData): Array<{ label: string; value: string; note?: string }> => [
  { label: 'Top-up', value: `${t.fee_bps / 100}% of each top-up, shown before you send`, note: 'Your wallet pays its own network fee' },
  { label: 'Spending, declines, disputes, refunds', value: '$0' }, { label: 'Foreign purchases', value: t.fx },
  ...t.tiers.map((x) => ({ label: `${x.name} tier`, value: x.price_cents ? `${usdCents(x.price_cents)}${x.one_time ? ' once, with 12 months' : ' a year'}, or by spend` : 'Free', note: x.design })),
  { label: 'Physical replacement card', value: usdCents(t.physical_usd * 100) }, { label: 'Points', value: `1 point = ${t.point_cents} cents as card balance`, note: 'Never paid out as crypto or cash' }];

export const WALLETS_LATER = 'Our deposit wallet addresses are published here once the funding processor is live.';
export const ATTEST_WHAT = 'Each month we publish what we owe cardholders beside what is held for them, with the document and its fingerprint so you can check that it was not changed later.';
export const ATTEST_NONE = 'None has been published yet. The first one appears here after the first full month with cards in use.';
export const attestRows = (a: Attestation): Array<{ label: string; value: string; note?: string }> => [
  { label: 'Month', value: monthName(a.month), note: `Made by ${a.by}, published ${longDate(a.published_at)}${a.note ? `. ${a.note}` : ''}` },
  { label: 'Cardholder balances', value: usdCents(a.balances_cents) }, { label: 'Points owed', value: usdCents(a.points_cents) }, { label: 'Held for cardholders', value: usdCents(a.held_cents), note: a.held_cents >= a.balances_cents + a.points_cents ? 'Covers balances and points' : 'Does not cover balances and points in full' }];

export const SECURITY_TEXT = 'PiggyBank never stores a full card number or security code: the card issuer holds them and shows them only in its own secure view. Online payment checks are on by default.';
export const actionsText = (t: TransparencyData): string => {
  const a = t.actions, why = Object.entries(a.by_reason).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(', ');
  return `${monthName(t.month)}: ${a.cases} ${a.cases === 1 ? 'account' : 'accounts'} restricted${why ? ` (${why})` : ''}.${a.median_hours !== null ? ` Half of the decisions came within ${a.median_hours} hours.` : ''}${a.returned_pct !== null ? ` Cards restored or balance returned: ${a.returned_pct}%.` : ''} Disputes: ${t.disputes.opened} opened, ${t.disputes.won} won, ${t.disputes.lost} lost. Disputes are always free.`;
};
export const MONTH_HEAD = ['Month', 'Accounts restricted', 'First answer', 'Decision', 'Disputes'];
const hours = (n: number | null) => (n === null ? 'None' : `${n} h`);
export const monthRow = (m: TransparencyData['months'][number]): string[] => [monthName(m.month), String(m.restricted), hours(m.reply_hours), hours(m.decision_hours), String(m.disputes)];
export const slaText = (x: TransparencyData['sla'][number]) => `${x.tier}: first answer promised within ${x.target_hours} hours, ${x.on_time_pct === null ? 'no cases yet' : `kept in ${x.on_time_pct}% of cases`}`;
const lasted = (m: number) => (m < 1 ? 'less than a minute' : m === 1 ? '1 minute' : m < 90 ? `${m} minutes` : `${Math.round(m / 6) / 10} hours`);
export const incidentText = (i: TransparencyData['incidents'][number]) => `${longDate(i.started_at)}: ${i.title} (${i.component}). ${i.resolved_at === null || i.minutes === null ? 'Still open' : `Fixed after ${lasted(i.minutes)}`}.`;
export const changeText = (c: { what: string; old: string | null; new: string | null; coming: boolean }) => `${c.what.replace(/\.$/, '')}${c.old && c.new ? `, from ${c.old} to ${c.new}` : ''}${c.coming ? ' (coming)' : ''}`;
