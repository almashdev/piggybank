import { whenUtc } from '@/lib/dates';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ActionForm } from '@/components/client';
import { call } from '@/lib/db/repo';
import { getHolder, issuerState, loadCard } from '@/server/account';
import { acceptTermsAction, accountSignOutAction, deleteRequestAction, freezeAction, supportAction } from '@/server/actions/account';

const when = (iso: string | null) => whenUtc(iso);
interface Msg { at: string; direction: 'in' | 'out'; body: string }

export default async function Page() {
  const h = await getHolder();
  if (!h) redirect('/account/sign-in');
  const st = await issuerState();
  if (!h.terms_ok) return (<>
    <p className="kicker">Before you continue</p><h1>Cardholder terms</h1>
    <p className="lead">The cardholder terms were updated (version {st.terms_version}). Read them, then accept to open your account.</p>
    <p><a href="/legal/terms" target="_blank" rel="noopener">Read the terms</a></p>
    {h.view_as ? <p className="muted">This cardholder has not accepted the current terms yet, so their account pages are closed.</p> : <>
      <form action={acceptTermsAction}><button className="btn btn--primary" type="submit">I accept the terms</button></form>
      <form action={accountSignOutAction} style={{ marginTop: 16 }}><button className="btn btn--sm" type="submit">Sign out</button></form></>}
  </>);
  const [v, msgs, notices] = await Promise.all([loadCard(h), call<Msg[]>('ch_support', { p_sid: h.sid }), call<{ unread: number }>('ch_notices', { p_sid: h.sid, p_limit: 1 })]);
  const c = v.card;
  return (<>
    <p className="kicker">Your account</p><h1>Your card</h1>
    <p className="row"><Link className="btn btn--sm" href="/account/concierge">Concierge offers</Link><Link className="btn btn--sm" href="/account/business">Business page</Link><Link className="btn btn--sm" href="/account/settings">Sign-in settings</Link><Link className="btn btn--sm" href="/account/updates">{notices.unread ? `Updates (${notices.unread} new)` : 'Updates'}</Link></p>
    <p className="muted">{h.email}{st.mode === 'fake' ? ' · test issuer: this is sample data, not a real card' : ''}</p>
    {v.stale && <p className="alert" role="status">The card service is not answering right now. {c ? `This is the last copy we have, from ${when(v.asOf)}.` : 'Try again in a few minutes.'}</p>}
    {v.reason === 'view_as' && <div className="card"><h2>Card data is hidden</h2><p>The card, the balance and the payments are not shown in a read-only view.</p></div>}
    {!c && !v.stale && v.reason !== 'view_as' && <div className="card"><h2>No card on this address yet</h2><p>Get your card through the Telegram bot, with this same email address.</p></div>}
    {c && <>
      <div className="card" data-testid="card"><p className="mono" style={{ fontSize: '1.5rem', letterSpacing: 2 }}>{`•••• •••• •••• ${c.last4}`}</p>
        <p><span className={`badge badge--${c.status === 'active' ? 'active' : 'failed'}`}>{c.status}</span> Balance <strong>{c.balance} {c.currency}</strong>{v.asOf && !v.stale ? <span className="hint"> as of {when(v.asOf)}</span> : null}</p>
        {!v.stale && <ActionForm action={freezeAction} submit={c.status === 'active' ? 'Freeze card' : 'Unfreeze card'} className="inline" small><input type="hidden" name="freeze" value={String(c.status === 'active')} /></ActionForm>}
        <p className="hint">The full card number, security code and PIN are never shown or stored on this website.</p></div>
      <h2 style={{ marginTop: 32 }}>Top up</h2>
      {v.routes.length ? <table className="facts" translate="no"><tbody>{v.routes.map((r) => <tr key={r.coin + r.network}><th scope="row">{r.coin} on {r.network}</th><td className="mono" style={{ overflowWrap: 'anywhere' }}>{r.address}<small>Send only {r.coin}, only on {r.network}.</small></td></tr>)}</tbody></table>
        : <p className="muted">Top-up addresses are shown when the card service answers.</p>}
      <h2 style={{ marginTop: 32 }}>Recent payments</h2>
      {c.transactions.length ? <div className="scroll"><table className="tbl"><thead><tr><th scope="col">When</th><th scope="col">Where</th><th scope="col">Amount</th><th scope="col">Status</th></tr></thead>
        <tbody>{c.transactions.map((t, i) => <tr key={i}><td>{when(t.at)}</td><td>{t.merchant}</td><td>{t.amount} {t.currency}</td><td>{t.status}</td></tr>)}</tbody></table></div> : <p className="muted">No payments yet.</p>}
    </>}
    <h2 style={{ marginTop: 32 }}>Support</h2>
    <div role="log" aria-label="Messages">{msgs.map((m) => <p key={m.at + m.direction} className={`bubble${m.direction === 'out' ? ' bubble--out' : ''}`}>{m.body}<small>{m.direction === 'in' ? 'You' : 'PiggyBank'} · {when(m.at)}</small></p>)}</div>
    {!h.view_as && <div className="card"><ActionForm action={supportAction} submit="Send to support"><div className="field"><label className="label" htmlFor="sup">Your message</label><textarea className="input" id="sup" name="body" required maxLength={4000} /></div></ActionForm></div>}
    {!h.view_as && <><h2 style={{ marginTop: 32 }}>Your data</h2>
    {h.deletion_requested ? <p className="ok-note">We have your request to delete this account. A person will confirm by email once the card is closed.</p>
      : <form action={deleteRequestAction}><p className="muted">Ask us to delete this account and what we hold about you.</p><button className="btn btn--sm" type="submit">Request deletion</button></form>}
    <form action={accountSignOutAction} style={{ marginTop: 24 }}><button className="btn btn--sm" type="submit">Sign out</button></form></>}
  </>);
}
