import Link from 'next/link';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { call } from '@/lib/db/repo';

const path = '/status';
export const metadata = meta({ title: 'PiggyBank service status', path, description: 'Live status of PiggyBank card payments, top-ups on each chain, the Telegram bot and the website, with 90 days of uptime and every incident.' });
interface C { key: string; name: string; status: string; note: string | null; uptime_90d: number | null; days: Array<{ d: string; ok: number }> }
interface I { id: string; component: string; title: string; impact: string; status: string; started_at: string; resolved_at: string | null; updates: Array<{ status: string; body: string; at: string }> }
const WORD: Record<string, string> = { operational: 'Working', degraded: 'Slower than normal', partial_outage: 'Partly down', major_outage: 'Down' };
const t = (iso: string) => new Date(iso).toLocaleString('en-CA', { timeZone: 'America/Toronto', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false });

export default async function Page() {
  const s = await call<{ at: string; overall: number; components: C[]; incidents: I[] }>('status_public').catch(() => null);
  return (
    <Shell path={path} trail={[['Home', '/'], ['Service status']]}>
      <div className="wrap narrow page">
        <p className="kicker">Service status</p><h1>Is PiggyBank working?</h1>
        {!s ? <div className="card"><h2>Status is loading slowly</h2><p>We could not read the live status just now. If something is not working, message the bot and a person will tell you.</p></div> : <>
          <p className="lead">{s.overall === 0 ? 'Everything is working.' : s.overall === 1 ? 'Something is slower than normal. Details below.' : 'Something is down. Details and updates below.'}</p>
          <p className="hint">Checked every minute. Last check {t(s.at)} (Toronto time).</p>
          <div className="stack">{s.components.map((c) => <div key={c.key} className="panel">
            <p><span className={`status-dot status-dot--${c.status}`} aria-hidden="true" /><strong>{c.name}</strong>: {WORD[c.status] ?? c.status}{c.uptime_90d !== null ? ` · ${c.uptime_90d}% over 90 days` : ''}</p>
            {c.days.length > 0 && <div className="uptime" aria-label={`${c.name}: daily uptime`}>{c.days.slice(-90).map((d) => <span key={d.d} title={`${d.d}: ${d.ok}%`} className={d.ok < 95 ? 'is-bad' : d.ok < 99.5 ? 'is-low' : ''} />)}</div>}
          </div>)}</div>
          <h2 style={{ marginTop: 32 }}>Incidents in the last 90 days</h2>
          {s.incidents.length ? s.incidents.map((i) => <article key={i.id} className="panel" style={{ marginTop: 12 }}>
            <h3>{i.title}</h3><p className="hint">{i.component} · {i.status === 'resolved' ? `resolved ${t(i.resolved_at ?? i.started_at)}` : i.status} · started {t(i.started_at)}</p>
            <ul>{i.updates.map((u, n) => <li key={n}>{t(u.at)}: {u.body}</li>)}</ul></article>) : <p className="muted">No incidents in the last 90 days.</p>}
        </>}
        <p>See also <Link href="/transparency">transparency numbers</Link>. The official status updates are also posted in our Telegram channel.</p>
        <TelegramButton from={path} label="Ask the bot" />
      </div>
    </Shell>
  );
}
