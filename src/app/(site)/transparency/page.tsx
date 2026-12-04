import Link from 'next/link';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { call } from '@/lib/db/repo';

const path = '/transparency';
export const metadata = meta({ title: 'PiggyBank transparency: fees, custody, actions', path, description: 'Every PiggyBank fee, where card balances are held, how often accounts are restricted and why, dispute results and the support times we actually hit.' });
interface T { fee_bps: number; fx: string; tiers: Array<{ name: string; design: string; price_cents: number | null; one_time: boolean; rate: number }>; physical_usd: number; point_cents: number; custody: string; wallets: string;
  security_contact: string; last_pentest: string; wind_down_days: number; wind_down_months: number; month: string;
  actions: { cases: number; by_reason: Record<string, number>; median_hours: number | null; returned_pct: number | null }; disputes: { opened: number; won: number; lost: number };
  sla: Array<{ tier: string; target_hours: number; on_time_pct: number | null }>; attestation: { at: string; balances_cents: number; points_cents: number; pending_topups: number; program_cents: number | null } | null; terms: Array<{ at: string; what: string }> }
const usd = (c: number | null | undefined) => `$${(Number(c ?? 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const d = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: 'America/Toronto', month: 'long', day: 'numeric', year: 'numeric' });

export default async function Page() {
  const t = await call<T>('transparency_public').catch(() => null);
  return (
    <Shell path={path} trail={[['Home', '/'], ['Transparency']]}>
      <div className="wrap narrow page">
        <p className="kicker">Transparency</p><h1>The numbers behind the card</h1>
        {!t ? <div className="card"><h2>The numbers are loading slowly</h2><p>Try again in a minute, or ask in the bot.</p></div> : <>
          <h2>Fees: the whole list</h2>
          <table className="facts"><tbody>
            <tr><th scope="row">Top-up</th><td>{t.fee_bps / 100}% of each top-up, shown before you send<small>Your wallet pays its own network fee</small></td></tr>
            <tr><th scope="row">Spending, declines, disputes, refunds</th><td>$0</td></tr>
            <tr><th scope="row">Foreign purchases</th><td>{t.fx}</td></tr>
            {t.tiers.map((x) => <tr key={x.name}><th scope="row">{x.name} tier</th><td>{x.price_cents ? `${usd(x.price_cents)}${x.one_time ? ' once, with 12 months' : ' a year'}, or by spend` : 'Free'}<small>{x.design}</small></td></tr>)}
            <tr><th scope="row">Physical replacement card</th><td>{usd(t.physical_usd * 100)}</td></tr>
            <tr><th scope="row">Points</th><td>1 point = {t.point_cents} cents as card balance<small>Never paid out as crypto or cash</small></td></tr>
          </tbody></table>
          <h2 style={{ marginTop: 32 }}>Where the money is</h2>
          <p>{t.custody}</p>
          {t.wallets ? <><p>Our deposit wallets, for anyone to check on chain:</p><pre className="mono" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{t.wallets}</pre></> : <p className="muted">Our deposit wallet addresses are published here once the funding processor is live.</p>}
          {t.attestation && <p>On {d(t.attestation.at)}: cardholder balances {usd(t.attestation.balances_cents)}, points owed {usd(t.attestation.points_cents)}, {t.attestation.pending_topups} top-ups in progress{t.attestation.program_cents !== null ? `, program account ${usd(t.attestation.program_cents)}` : ''}. An outside attestation is planned.</p>}
          <h2 style={{ marginTop: 32 }}>When we act on an account ({t.month})</h2>
          <p>Accounts restricted: {t.actions.cases}{Object.keys(t.actions.by_reason).length ? ` (${Object.entries(t.actions.by_reason).map(([k, v]) => `${k.replace(/_/g, ' ')}: ${v}`).join(', ')})` : ''}. Median time to a decision: {t.actions.median_hours ?? 'none yet'}{t.actions.median_hours !== null ? ' hours' : ''}. Restored or balance returned: {t.actions.returned_pct ?? 'none yet'}{t.actions.returned_pct !== null ? '%' : ''}.</p>
          <p>Our promise: a case card at once with the reason, a first human reply within 24 hours, a decision within 5 business days, and the remaining balance returned unless a legal order stops it. Extra checks happen only after a flagged deposit, chargeback abuse, an issuer request or a legal order.</p>
          <p>Disputes: {t.disputes.opened} opened, {t.disputes.won} won, {t.disputes.lost} lost. Disputes are always free.</p>
          <h2 style={{ marginTop: 32 }}>Support times we hit</h2>
          <ul>{t.sla.map((x) => <li key={x.tier}>{x.tier}: first reply promised within {x.target_hours} hours, on time {x.on_time_pct ?? 'n/a'}{x.on_time_pct !== null ? '%' : ''}</li>)}</ul>
          <h2 style={{ marginTop: 32 }}>If we ever close</h2>
          <p>{t.wind_down_days} days&apos; notice, and balances stay withdrawable for {t.wind_down_months} months.</p>
          <h2 style={{ marginTop: 32 }}>Security</h2>
          <p>PiggyBank never stores a card number or security code: the card issuer holds them and shows them only in its own secure view. Online payment checks (3DS) are on by default. Report a security problem to {t.security_contact}{t.last_pentest ? `. Last outside security test: ${t.last_pentest}` : ''}.</p>
          <h2 style={{ marginTop: 32 }}>Rewards terms changes</h2>
          {t.terms.length ? <ul>{t.terms.map((x, i) => <li key={i}>{d(x.at)}: {x.what}</li>)}</ul> : <p className="muted">No changes since launch. A change only affects future earning, with 30 days&apos; notice.</p>}
        </>}
        <p>See the live <Link href="/status">service status</Link> and the <Link href="/fees">fee schedule</Link>.</p>
        <TelegramButton from={path} label="Ask the bot" />
      </div>
    </Shell>
  );
}
