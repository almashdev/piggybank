import Link from 'next/link';
import '@/styles/comms.css';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { Facts } from '@/features/site/LegalPage';
import { actionsText, attestRows, ATTEST_NONE, ATTEST_WHAT, changeText, feeRows, incidentText, monthName, monthRow, MONTH_HEAD, SECURITY_TEXT, slaText, WALLETS_LATER, type TransparencyData } from '@/features/site/status';
import { call } from '@/lib/db/repo';

const path = '/transparency';
export const metadata = meta({ title: 'PiggyBank transparency: fees, custody, actions', path, description: 'Every PiggyBank fee, where card balances are held, the monthly balance statement, how often accounts are restricted, support times and every incident.' });
const d = (iso: string) => new Date(iso).toLocaleDateString('en-US', { timeZone: 'America/Toronto', month: 'long', day: 'numeric', year: 'numeric' });

export default async function Page() {
  const t = await call<TransparencyData>('transparency_public').catch(() => null);
  return (
    <Shell path={path} trail={[['Home', '/'], ['Transparency']]}>
      <div className="wrap narrow page">
        <p className="kicker">Transparency</p><h1>The numbers behind the card</h1>
        {!t ? <div className="card"><h2>The numbers are loading slowly</h2><p>Try again in a minute, or ask in the bot.</p></div> : <div className="doc">
          <section><h2>Fees: the whole list</h2><Facts rows={feeRows(t)} /></section>
          <section><h2>Where the money is</h2><p>{t.custody}</p>
            {t.wallets ? <><p>Our deposit wallets, for anyone to check on chain:</p><pre className="mono" style={{ whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>{t.wallets}</pre></> : <p className="muted">{WALLETS_LATER}</p>}</section>
          <section className="attest" id="attestation"><h2>Monthly balance statement</h2><p>{ATTEST_WHAT}</p>
            {t.attestations.length ? t.attestations.map((a, i) => <details key={a.month} open={i === 0} className="panel" style={{ margin: '0 0 12px' }}><summary>{monthName(a.month)}</summary><Facts rows={attestRows(a)} />
              {a.file && <p style={{ marginTop: 12 }}><a href={`/transparency/statement/${a.month.slice(0, 7)}`} rel="nofollow">Download the document</a><br /><small className="hint">Fingerprint (SHA-256): <code>{a.sha256}</code></small></p>}</details>) : <p className="muted">{ATTEST_NONE}</p>}</section>
          <section><h2>When we act on an account</h2><p>{actionsText(t)}</p>
            <p>The rules are on the <Link href="/freeze-policy">account actions page</Link>. Extra checks happen only after a flagged top-up, dispute abuse, an issuer request or a legal order.</p>
            <div className="scroll"><table className="tbl months"><thead><tr>{MONTH_HEAD.map((h) => <th key={h} scope="col">{h}</th>)}</tr></thead>
              <tbody>{t.months.map((m) => <tr key={m.month}>{monthRow(m).map((v, i) => (i ? <td key={i} data-label={MONTH_HEAD[i]}>{v}</td> : <th key={i} scope="row">{v}</th>))}</tr>)}</tbody></table></div>
            <p className="hint">First answer and decision are the middle value of the month: half were faster.</p></section>
          <section><h2>Support times we hit</h2><ul>{t.sla.map((x) => <li key={x.tier}>{slaText(x)}</li>)}</ul></section>
          <section id="incidents"><h2>Incident log</h2>{t.incidents.length ? <ul>{t.incidents.map((x, i) => <li key={i}>{incidentText(x)}</li>)}</ul> : <p className="muted">No incidents in the last 12 months.</p>}</section>
          <section><h2>If we ever close</h2><p>You get {t.wind_down_days} days of notice, and balances stay withdrawable for {t.wind_down_months} months.</p></section>
          <section><h2>Security</h2><p>{SECURITY_TEXT} Report a security problem to <a href={`mailto:${t.security_contact}`}>{t.security_contact}</a>.{t.last_pentest ? ` Last outside security test: ${t.last_pentest}.` : ''}</p></section>
          <section id="changes"><h2>Changes to points, fees and tiers</h2><p>A change that is worse for you starts {t.notice_days} days after we tell you. The <Link href="/rewards-terms">points terms</Link> hold the rules of today.</p>
            {t.terms.length ? <ul className="log">{t.terms.map((x, i) => <li key={i}><time dateTime={x.at}>{d(x.at)}</time><p>{changeText(x)}</p></li>)}</ul> : <p className="muted">No changes since launch.</p>}</section>
        </div>}
        <p style={{ marginTop: 32 }}>See the live <Link href="/status">service status</Link> and the <Link href="/fees">fee schedule</Link>.</p>
        <TelegramButton from={path} label="Ask the bot" />
      </div>
    </Shell>
  );
}
