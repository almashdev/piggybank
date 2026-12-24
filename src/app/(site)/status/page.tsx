import Link from 'next/link';
import '@/styles/comms.css';
import { ActionForm } from '@/components/client';
import { Shell, TelegramButton } from '@/components/site';
import { meta } from '@/features/site/content';
import { Guard } from '@/features/site/forms';
import { STATUS_WORD, statusDate as t, statusLead, type StatusData } from '@/features/site/status';
import { call } from '@/lib/db/repo';
import { statusSubAction } from '@/server/actions/public';

const path = '/status';
export const metadata = meta({ title: 'PiggyBank service status', path, description: 'Live status of PiggyBank card payments, top-ups on each chain, the Telegram bot and the website, with 90 days of uptime and every incident.' });

export default async function Page() {
  const s = await call<StatusData>('status_public').catch(() => null);
  return (
    <Shell path={path} trail={[['Home', '/'], ['Service status']]}>
      <div className="wrap narrow page">
        <p className="kicker">Service status</p><h1>Is PiggyBank working?</h1>
        {!s ? <div className="card"><h2>Status is loading slowly</h2><p>We could not read the live status just now. If something is not working, message the bot and a person will tell you.</p></div> : <>
          <p className="lead">{statusLead(s)}</p>
          <p className="hint">{s.at ? `Checked every few minutes. Last check ${t(s.at)} (Toronto time).` : 'The first check has not run yet.'}</p>
          <ul className="status-list">{s.components.map((c) => <li key={c.key}>
            <p className="status-row"><strong><span className={`status-dot status-dot--${c.status}`} aria-hidden="true" />{c.name}</strong><span>{STATUS_WORD[c.status] ?? c.status}</span></p>
            {c.note && c.status !== 'operational' && c.status !== 'unknown' && <p className="hint">{c.note}</p>}
            {c.days.length > 0 && <><div className="uptime" role="img" aria-label={`${c.name}: uptime of each day, ${c.uptime_90d}% over 90 days`}>{c.days.slice(-90).map((d) => <span key={d.d} title={`${d.d}: ${d.ok}%`} className={d.ok < 95 ? 'is-bad' : d.ok < 99.5 ? 'is-low' : ''} />)}</div>
              <p className="hint">{c.uptime_90d}% over {c.days.length < 90 ? `${c.days.length} ${c.days.length === 1 ? 'day' : 'days'} measured` : '90 days'}</p></>}
          </li>)}</ul>
          <h2 style={{ marginTop: 32 }}>Incidents in the last 90 days</h2>
          {s.incidents.length ? s.incidents.map((i) => <article key={i.id} className="panel" style={{ marginTop: 12 }}>
            <h3>{i.title}</h3><p className="hint">{i.component} · {i.status === 'resolved' ? `resolved ${t(i.resolved_at ?? i.started_at)}` : i.status} · started {t(i.started_at)}</p>
            <ul className="log">{i.updates.map((u, n) => <li key={n}><time dateTime={u.at}>{t(u.at)}</time><p>{u.body}</p></li>)}</ul></article>) : <p className="muted">No incidents in the last 90 days.</p>}
        </>}
        <div className="card" style={{ marginTop: 32 }} id="updates"><h2>Get told when something breaks</h2>
          <p className="muted">An email when an incident starts, when there is news about it, and when it ends.{s?.channel ? <> The same news is in <a href={`https://t.me/${s.channel}`} rel="noopener">our Telegram channel</a>.</> : null}</p>
          <ActionForm action={statusSubAction} submit="Send me updates">
            <div className="field"><label className="label" htmlFor="status-email">Email</label><input className="input" id="status-email" name="email" type="email" autoComplete="email" required maxLength={254} /></div><Guard />
          </ActionForm></div>
        <p style={{ marginTop: 32 }}>See also the <Link href="/transparency">transparency numbers</Link>.</p>
        <TelegramButton from={path} label="Ask the bot" />
      </div>
    </Shell>
  );
}
